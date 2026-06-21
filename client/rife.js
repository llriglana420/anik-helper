var RifePanel = {
  busy: false,
  serverReady: false,
  _fakeProgressTimer: null,

  init: function () {
    App.registerScreenHandler("neural-rife", this.onShow.bind(this));

    document.getElementById("rifeRunBtn").addEventListener("click", function () {
      RifePanel.run(this);
    });

    document.getElementById("rifeCheckServer").addEventListener("click", function () {
      RifePanel.ensureServer(true);
    });

    document.getElementById("rifeInstall").addEventListener("click", function () {
      RifePanel.runSetup(this);
    });

    document.getElementById("rifeMode").addEventListener("change", function () {
      var row = document.getElementById("rifeTargetRow");
      row.hidden = this.value !== "target_fps";
    });
  },

  onShow: function () {
    this.ensureServer(false);
  },

  setStatus: function (text, type) {
    var el = document.getElementById("rifeServerStatus");
    el.textContent = text;
    el.className = "biref-status" + (type ? " biref-status--" + type : "");
  },

  setProgress: function (text) {
    var el = document.getElementById("rifeProgress");
    if (el) {
      el.textContent = text || "";
    }
  },

  setProgressStage: function (step, total, label, pct, text, indeterminate) {
    var box = document.getElementById("rifeProgressBox");
    var stepEl = document.getElementById("rifeProgressStep");
    var fill = document.getElementById("rifeProgressFill");
    var pctEl = document.getElementById("rifeProgressPct");

    if (box) {
      box.hidden = false;
      box.className = "biref-progress-box" + (indeterminate ? " biref-progress-box--indeterminate" : "");
    }
    if (stepEl) {
      stepEl.textContent = "Шаг " + step + " из " + total + " — " + label;
    }
    if (fill) {
      fill.style.width = Math.max(0, Math.min(100, pct)) + "%";
    }
    if (pctEl) {
      pctEl.textContent = Math.round(pct) + "%";
    }
    this.setProgress(text || label + "…");
  },

  stopFakeProgress: function () {
    if (this._fakeProgressTimer) {
      clearInterval(this._fakeProgressTimer);
      this._fakeProgressTimer = null;
    }
  },

  startFakeProgress: function (fromPct, toPct) {
    var self = this;
    this.stopFakeProgress();
    var current = fromPct;
    this._fakeProgressTimer = setInterval(function () {
      if (current >= toPct) {
        return;
      }
      current += 1;
      var fill = document.getElementById("rifeProgressFill");
      if (fill) {
        fill.style.width = current + "%";
      }
      var pctEl = document.getElementById("rifeProgressPct");
      if (pctEl) {
        pctEl.textContent = Math.round(current) + "%";
      }
    }, 200);
  },

  formatHealthStatus: function (data) {
    var device = data.device || "cpu";
    var rife = data.rife_models || {};
    var parts = [];
    if (rife["v4.25"]) {
      parts.push("v4.25 ok");
    }
    if (rife["v4.9"]) {
      parts.push("v4.9 ok");
    }
    var modelsText = parts.length ? parts.join(", ") : "модели не скачаны — запустите setup";
    return "Сервер работает (" + device + ", RIFE: " + modelsText + ")";
  },

  ensureServer: function (manual) {
    var self = this;
    var runBtn = document.getElementById("rifeRunBtn");

    if (!NeuroServer.hasNode()) {
      this.setStatus("Нужен Node.js в CEP — перезапустите After Effects", "error");
      document.getElementById("rifeInstall").hidden = true;
      if (runBtn) {
        runBtn.disabled = true;
      }
      return;
    }

    if (!NeuroServer.isInstalled()) {
      this.serverReady = false;
      this.setStatus("Сервер не установлен — нажмите «Установить»", "error");
      document.getElementById("rifeInstall").hidden = false;
      if (runBtn) {
        runBtn.disabled = true;
      }
      return;
    }

    document.getElementById("rifeInstall").hidden = true;
    if (runBtn) {
      runBtn.disabled = false;
    }
    this.setStatus("Запуск сервера…", "pending");

    NeuroServer.start()
      .then(function (data) {
        self.serverReady = true;
        self.setStatus(self.formatHealthStatus(data), "ok");
        if (manual) {
          self.setProgress("");
        }
      })
      .catch(function (err) {
        self.serverReady = false;
        self.setStatus("Не удалось запустить сервер", "error");
        if (manual) {
          self.setProgress(err.message || String(err));
        }
      });
  },

  runSetup: function (btn) {
    if (!NeuroServer.runSetup()) {
      alert("Не удалось открыть установщик");
      return;
    }
    if (btn) {
      btn.disabled = true;
    }
    this.setStatus("Идёт установка (PyTorch + RIFE модели)…", "pending");
    this.setProgress("Дождитесь Setup complete, затем «Проверить сервер».");
  },

  normalizeVersion: function (version) {
    if (version === "v4.6") {
      return "v4.25";
    }
    if (version === "v4.9") {
      return "v4.9";
    }
    return "v4.25";
  },

  getOptions: function () {
    return {
      version: this.normalizeVersion(document.getElementById("rifeModel").value),
      mode: document.getElementById("rifeMode").value,
      target_fps: parseInt(document.getElementById("rifeTargetFps").value, 10)
    };
  },

  versionTag: function (version) {
    return version === "v4.9" ? "_rife_v49" : "_rife_v425";
  },

  run: function (btn) {
    if (this.busy) {
      return;
    }
    if (!this.serverReady) {
      this.ensureServer(false);
      this.setProgress("Дождитесь запуска сервера…");
      return;
    }

    var self = this;
    this.busy = true;
    this.setProgressStage(1, 3, "Экспорт кадров", 10, "Экспорт кадров слоя (Work Area)…", false);

    if (btn) {
      btn.disabled = true;
    }

    App.ensureHostReady(function () {
      App.csInterface.evalScript("anikRifeExportSelected()", function (result) {
        self.handleExport(result, btn);
      });
    });
  },

  handleExport: function (result, btn) {
    var self = this;

    this.parseHostResult(result, function (data) {
      var opts = self.getOptions();
      self.setProgressStage(
        2,
        3,
        "RIFE",
        30,
        "RIFE " +
          opts.version +
          ": интерполяция " +
          data.frameCount +
          " кадров…",
        true
      );
      self.startFakeProgress(30, 85);

      var controller = new AbortController();
      var timeout = setTimeout(function () {
        controller.abort();
      }, NeuroServer.RIFE_MAX_WAIT_MS || 600000);

      fetch(NeuroServer.SERVER_URL + "/rife/interpolate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input_dir: data.inputDir,
          output_dir: data.outputDir,
          version: opts.version,
          source_fps: data.sourceFps,
          mode: opts.mode,
          target_fps: opts.target_fps
        }),
        signal: controller.signal
      })
        .then(function (res) {
          clearTimeout(timeout);
          return NeuroServer.parseJsonResponse(res).then(function (body) {
            if (!res.ok || !body.ok) {
              throw new Error(body.error || "Ошибка сервера");
            }
            return body;
          });
        })
        .then(function (body) {
          self.stopFakeProgress();
          self.setProgressStage(3, 3, "Импорт в AE", 90, "Импорт sequence и создание comp…", false);
          self.importResult(data, body, btn);
        })
        .catch(function (err) {
          clearTimeout(timeout);
          self.finish(btn, "Ошибка: " + (err.message || err), true);
        });
    }, function (msg) {
      self.finish(btn, msg, true);
    });
  },

  importResult: function (exportData, body, btn) {
    var self = this;
    var opts = this.getOptions();
    var tag = this.versionTag(opts.version);
    var compName = exportData.baseName + tag;
    var firstFrame = exportData.outputDir + "/00000.png";
    var escapedFrame = App.escapeForEval(firstFrame);
    var escapedComp = App.escapeForEval(exportData.compName);
    var escapedRifeComp = App.escapeForEval(compName);
    var alignStart = exportData.alignStart || 0;

    var script =
      'anikRifeImportResult("' +
      escapedFrame +
      '", "' +
      escapedComp +
      '", "' +
      escapedRifeComp +
      '", ' +
      body.output_fps +
      ", " +
      alignStart +
      ")";

    App.csInterface.evalScript(script, function (result) {
      self.parseHostResult(result, function (data) {
        self.finish(
          btn,
          "Готово: " +
            data.compName +
            " (" +
            body.output_frames +
            " кадров, " +
            Math.round(body.output_fps) +
            " fps, " +
            opts.version +
            ")",
          false
        );
      }, function (msg) {
        self.finish(btn, msg, true);
      });
    });
  },

  finish: function (btn, message, isError) {
    this.busy = false;
    this.stopFakeProgress();

    if (isError) {
      this.setProgressStage(3, 3, "Ошибка", 100, message, false);
      var box = document.getElementById("rifeProgressBox");
      if (box) {
        box.classList.add("biref-progress-box--error");
      }
      this.ensureServer(false);
    } else {
      this.setProgressStage(3, 3, "Готово", 100, message, false);
      var doneBox = document.getElementById("rifeProgressBox");
      if (doneBox) {
        doneBox.classList.add("biref-progress-box--done");
      }
    }

    if (btn) {
      btn.disabled = false;
    }
  },

  parseHostResult: function (result, onOk, onError) {
    if (!result || result.indexOf("EvalScript error") !== -1) {
      if (onError) {
        onError("CEP не подключён к After Effects");
      }
      return;
    }

    try {
      var response = JSON.parse(result);
      if (!response.ok) {
        if (onError) {
          onError(response.error || "Ошибка");
        }
        return;
      }
      if (onOk) {
        onOk(response);
      }
    } catch (e) {
      if (onError) {
        onError("Ошибка ответа: " + result);
      }
    }
  }
};

RifePanel.init();