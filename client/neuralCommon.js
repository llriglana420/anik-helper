function createBgRemovalPanel(cfg) {
  var panel = {
    busy: false,
    serverReady: false,
    _fakeProgressTimer: null,

    STAGES: {
      export: { step: 1, total: 3, pct: 20, label: "Экспорт слоя" },
      process: { step: 2, total: 3, pct: 55, label: cfg.processLabel },
      import: { step: 3, total: 3, pct: 88, label: "Импорт в AE" },
      done: { step: 3, total: 3, pct: 100, label: "Готово" }
    },

    init: function () {
      App.registerScreenHandler(cfg.screenId, this.onShow.bind(this));

      document.getElementById(cfg.ids.removeBtn).addEventListener("click", function () {
        panel.removeBackground(this);
      });

      document.getElementById(cfg.ids.checkBtn).addEventListener("click", function () {
        panel.ensureServer(true);
      });

      document.getElementById(cfg.ids.installBtn).addEventListener("click", function () {
        panel.runSetup(this);
      });
    },

    el: function (key) {
      return document.getElementById(cfg.ids[key]);
    },

    onShow: function () {
      this.ensureServer(false);
    },

    getRequestOptions: function () {
      if (cfg.getRequestOptions) {
        return cfg.getRequestOptions();
      }
      return {};
    },

    setStatus: function (text, type) {
      var el = this.el("status");
      el.textContent = text;
      el.className = "biref-status" + (type ? " biref-status--" + type : "");
    },

    setProgress: function (text) {
      var el = this.el("progressText");
      if (el) {
        el.textContent = text || "";
      }
    },

    showProgressBox: function () {
      var box = this.el("progressBox");
      if (box) {
        box.hidden = false;
        box.className = "biref-progress-box";
      }
    },

    stopFakeProgress: function () {
      if (this._fakeProgressTimer) {
        clearInterval(this._fakeProgressTimer);
        this._fakeProgressTimer = null;
      }
      var box = this.el("progressBox");
      if (box) {
        box.classList.remove("biref-progress-box--indeterminate");
      }
    },

    setProgressBar: function (pct) {
      var fill = this.el("progressFill");
      var pctEl = this.el("progressPct");
      if (fill) {
        fill.style.width = Math.max(0, Math.min(100, pct)) + "%";
      }
      if (pctEl) {
        pctEl.textContent = Math.round(pct) + "%";
      }
    },

    setProgressStage: function (stageKey, text, indeterminate) {
      var stage = this.STAGES[stageKey];
      var box = this.el("progressBox");
      var stepEl = this.el("progressStep");

      if (!stage) {
        return;
      }

      this.showProgressBox();

      if (stepEl) {
        stepEl.textContent = "Шаг " + stage.step + " из " + stage.total + " — " + stage.label;
      }

      this.setProgressBar(stage.pct);
      this.setProgress(text || stage.label + "…");

      if (box) {
        box.classList.toggle("biref-progress-box--indeterminate", !!indeterminate);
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
        self.setProgressBar(current);
      }, 120);
    },

    setInstallVisible: function (visible) {
      var btn = this.el("installBtn");
      if (btn) {
        btn.hidden = !visible;
      }
    },

    formatHealthStatus: function (data) {
      var device = data.device || "cpu";
      var loaded = data.biref_loaded || data.rmbg_loaded || data.model_loaded;
      var modelText = loaded ? "модель загружена" : "модель при первом запросе";
      return "Сервер работает (" + device + ", " + modelText + ")";
    },

    ensureServer: function (manual) {
      var self = this;
      var removeBtn = this.el("removeBtn");

      if (!NeuroServer.hasNode()) {
        this.setStatus("Нужен Node.js в CEP — перезапустите After Effects", "error");
        this.setInstallVisible(false);
        if (removeBtn) {
          removeBtn.disabled = true;
        }
        return;
      }

      if (!NeuroServer.isInstalled()) {
        this.serverReady = false;
        this.setStatus(cfg.notInstalledText, "error");
        this.setInstallVisible(true);
        if (removeBtn) {
          removeBtn.disabled = true;
        }
        if (manual) {
          this.setProgress("После установки вернитесь сюда.");
        }
        return;
      }

      this.setInstallVisible(false);
      if (removeBtn) {
        removeBtn.disabled = false;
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

      this.setStatus("Идёт установка в отдельном окне…", "pending");
      this.setProgress('Дождитесь «Setup complete», затем «Проверить сервер».');
    },

    removeBackground: function (btn) {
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
      this.setProgressStage("export", "Экспорт слоя из After Effects…");

      if (btn) {
        btn.disabled = true;
      }

      App.ensureHostReady(function () {
        var extPath = App.escapeForEval(App.getExtensionPath());
        App.csInterface.evalScript(cfg.exportScript(extPath), function (result) {
          self.handleExportResult(result, btn);
        });
      });
    },

    handleExportResult: function (result, btn) {
      var self = this;

      this.handleResponse(result, function (data) {
        self.setProgressStage("process", cfg.processingText, true);
        self.startFakeProgress(25, 82);

        fetch(NeuroServer.SERVER_URL + cfg.apiPath, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            Object.assign(
              {
                input_path: data.inputPath,
                output_path: data.outputPath
              },
              data.maskPath ? { mask_path: data.maskPath } : {},
              data.maskMode ? { mask_mode: data.maskMode } : {},
              data.invertMask ? { invert_mask: true } : {},
              self.getRequestOptions()
            )
          )
        })
          .then(function (res) {
            return NeuroServer.parseJsonResponse(res).then(function (body) {
              if (!res.ok || !body.ok) {
                throw new Error(body.error || "Ошибка сервера");
              }
              return body;
            });
          })
          .then(function (body) {
            self.stopFakeProgress();
            self.setProgressStage("import", "Импорт результата в композицию…");
            self.importResult(body.output_path, data.compName, data.workDir, btn);
          })
          .catch(function (err) {
            self.finish(btn, "Ошибка: " + (err.message || err), true);
          });
      }, function (msg) {
        self.finish(btn, msg, true);
      });
    },

    importResult: function (outputPath, compName, workDir, btn) {
      var self = this;
      var escapedPath = App.escapeForEval(outputPath);
      var escapedComp = App.escapeForEval(compName);

      App.csInterface.evalScript(cfg.importScript(escapedPath, escapedComp), function (result) {
        self.handleResponse(result, function (data) {
          var folderHint = workDir ? " Файл: " + workDir : "";
          var projectHint = data.projectFolder ? " Проект AE: " + data.projectFolder : "";
          self.finish(
            btn,
            "Готово: слой " + data.layerName + "." + projectHint + folderHint,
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
        this.showProgressBox();
        var box = this.el("progressBox");
        if (box) {
          box.classList.add("biref-progress-box--error");
        }
        this.setProgressBar(100);
        this.setProgress(message);
        var stepEl = this.el("progressStep");
        if (stepEl) {
          stepEl.textContent = "Ошибка";
        }
      } else {
        this.setProgressStage("done", message);
        var doneBox = this.el("progressBox");
        if (doneBox) {
          doneBox.classList.add("biref-progress-box--done");
        }
      }

      if (btn) {
        btn.disabled = false;
      }

      if (isError) {
        this.ensureServer(false);
      }
    },

    handleResponse: function (result, onOk, onError) {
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

  return panel;
}