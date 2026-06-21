var MnpPanel = {
  loaded: false,

  init: function () {
    App.registerScreenHandler("mnp-t2", this.onShow.bind(this));
    this.bindControls();
  },

  bindControls: function () {
    var self = this;

    document.querySelectorAll("#screen-mnp-t2 [data-mnp-action]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        self.runAction(btn.getAttribute("data-mnp-action"), btn);
      });
    });

    document.getElementById("mnpApply").addEventListener("click", function () {
      self.runAction("applySettings", this, {
        durationIndex: parseInt(document.getElementById("mnpDuration").value, 10),
        fpsIndex: parseInt(document.getElementById("mnpFps").value, 10)
      });
    });

    document.getElementById("mnpCreate").addEventListener("click", function () {
      self.runAction("create", this, {
        unitIndex: parseInt(document.getElementById("mnpUnit").value, 10),
        size: document.getElementById("mnpSize").value
      });
    });

    document.getElementById("mnpShowErrors").addEventListener("click", function () {
      alert(document.getElementById("mnpErrors").textContent);
    });

    document.getElementById("mnpClearErrors").addEventListener("click", function () {
      self.runAction("clearErrors");
    });

    document.getElementById("mnpLayerList").addEventListener("click", function () {
      self.runAction("layerList", this, null, function (response) {
        if (response.layerList) {
          alert(response.layerList);
        }
      });
    });
  },

  onShow: function () {
    if (!this.loaded) {
      this.loadScript();
    }
  },

  loadScript: function () {
    var flightEl = document.getElementById("mnpFlight");
    var errorsEl = document.getElementById("mnpErrors");
    flightEl.textContent = "Загрузка…";

    App.ensureHostReady(function () {
      var extPath = App.escapeForEval(App.getExtensionPath());

      App.csInterface.evalScript('anikLoadMnpScript("' + extPath + '")', function (result) {
        MnpPanel.handleResponse(result, function (response) {
          MnpPanel.loaded = true;
          flightEl.textContent = response.flight || "MNP";
          errorsEl.textContent = response.errors || "Вывод ошибок";
        }, function (msg) {
          flightEl.textContent = "Ошибка";
          errorsEl.textContent = msg;
        });
      });
    });
  },

  runAction: function (action, btn, params, onSuccess) {
    var self = this;
    var paramsJson = params ? JSON.stringify(params) : "";
    var escapedParams = App.escapeForEval(paramsJson);
    var extPath = App.escapeForEval(App.getExtensionPath());

    if (btn) {
      btn.disabled = true;
      btn.classList.add("menu-item--loading");
    }

    App.ensureHostReady(function () {
      App.csInterface.evalScript(
        'anikMnpAction("' + extPath + '", "' + App.escapeForEval(action) + '", "' + escapedParams + '")',
        function (result) {
          if (btn) {
            btn.disabled = false;
            btn.classList.remove("menu-item--loading");
          }

          self.handleResponse(result, function (response) {
            if (response.errors) {
              document.getElementById("mnpErrors").textContent = response.errors;
            }
            if (onSuccess) {
              onSuccess(response);
            }
          });
        }
      );
    });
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
        } else {
          alert(response.error || "Ошибка");
        }
        return;
      }
      if (onOk) {
        onOk(response);
      }
    } catch (e) {
      if (onError) {
        onError(result);
      } else {
        alert("Ошибка ответа: " + result);
      }
    }
  },

  open: function () {
    App.showScreen("mnp-t2");
  }
};

MnpPanel.init();
