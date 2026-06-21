var Tirazhi = {
  init: function () {
    App.registerScreenHandler("t2", this.loadT2Scripts.bind(this));

    document.querySelectorAll("#screen-tirazhi [data-action]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        Tirazhi.handleAction(btn.getAttribute("data-action"));
      });
    });
  },

  handleAction: function (action) {
    if (action === "ozon") {
      console.log("OZON — пока не реализовано");
      return;
    }

    console.log("action:", action);
  },

  loadT2Scripts: function () {
    var menu = document.getElementById("t2ScriptsMenu");
    menu.innerHTML = '<p class="menu-status">Загрузка скриптов…</p>';

    App.ensureHostReady(function () {
      var extPath = App.escapeForEval(App.getExtensionPath());

      App.csInterface.evalScript('anikListT2Scripts("' + extPath + '")', function (result) {
        if (!result || result.indexOf("EvalScript error") !== -1) {
          menu.innerHTML = '<p class="menu-status menu-status--error">CEP не подключён к After Effects</p>';
          return;
        }

        var response;

        try {
          response = JSON.parse(result);
        } catch (e) {
          menu.innerHTML =
            '<p class="menu-status menu-status--error">Ошибка ответа: ' + result + "</p>";
          return;
        }

        if (!response.ok) {
          menu.innerHTML =
            '<p class="menu-status menu-status--error">' + (response.error || "Неизвестная ошибка") + "</p>";
          return;
        }

        if (!response.scripts.length) {
          menu.innerHTML = '<p class="menu-status">Скрипты не найдены в папке sripts_t2</p>';
          return;
        }

        menu.innerHTML = "";

        response.scripts.forEach(function (script) {
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "menu-item menu-item--grid";
          btn.setAttribute("data-script", script.file);
          btn.innerHTML =
            '<img src="../media/icon-script.svg" alt="" width="32" height="32">' +
            "<span>" + script.label + "</span>";
          btn.addEventListener("click", function () {
            if (script.file.indexOf("MNP_TSL_v01") !== -1) {
              MnpPanel.open();
            } else {
              Tirazhi.runScript(script.file, btn);
            }
          });
          menu.appendChild(btn);
        });
      });
    });
  },

  runScript: function (relativePath, btn) {
    btn.disabled = true;
    btn.classList.add("menu-item--loading");

    var extPath = App.escapeForEval(App.getExtensionPath());
    var escapedPath = App.escapeForEval(relativePath);

    App.ensureHostReady(function () {
      App.csInterface.evalScript(
        'anikRunExternalScript("' + extPath + '", "' + escapedPath + '")',
        function (result) {
          btn.disabled = false;
          btn.classList.remove("menu-item--loading");

          if (!result || result.indexOf("EvalScript error") !== -1) {
            alert("Не удалось выполнить скрипт. Откройте панель в After Effects.");
            return;
          }

          try {
            var response = JSON.parse(result);
            if (!response.ok) {
              alert(response.error || "Ошибка запуска скрипта");
            }
          } catch (e) {
            alert("Ошибка ответа: " + result);
          }
        }
      );
    });
  }
};

Tirazhi.init();
