/**
 * Обновления расширения.
 * Сейчас — заглушка. Позже: проверка релизов на GitHub и установка.
 */
var Updater = {
  VERSION: "v0.01",

  // Заполнить при подключении GitHub, например: owner "user", repo "anik-helper"
  GITHUB: {
    owner: "",
    repo: "",
    releaseApiUrl: function () {
      if (!this.owner || !this.repo) {
        return null;
      }
      return (
        "https://api.github.com/repos/" + this.owner + "/" + this.repo + "/releases/latest"
      );
    }
  },

  init: function () {
    var versionEl = document.getElementById("appVersion");
    var btn = document.getElementById("btnUpdate");
    var statusEl = document.getElementById("updateStatus");

    if (versionEl) {
      versionEl.textContent = this.VERSION;
    }

    if (btn) {
      btn.addEventListener("click", function () {
        Updater.onUpdateClick(statusEl, btn);
      });
    }
  },

  onUpdateClick: function (statusEl, btn) {
    this.setStatus(statusEl, "Проверка обновлений…");
    btn.disabled = true;

    this.checkForUpdates()
      .then(function (result) {
        if (result.hasUpdate) {
          Updater.setStatus(
            statusEl,
            "Доступна " + result.latestVersion + " (скоро: загрузка с GitHub)"
          );
          // Updater.downloadAndInstall(result.downloadUrl);
        } else {
          Updater.setStatus(statusEl, result.message || "У вас актуальная версия");
        }
      })
      .catch(function (err) {
        Updater.setStatus(statusEl, err.message || "Ошибка проверки");
      })
      .then(function () {
        btn.disabled = false;
      });
  },

  setStatus: function (el, text) {
    if (el) {
      el.textContent = text;
    }
  },

  /**
   * Заглушка: позже запрос к GitHub Releases API.
   * @returns {Promise<{hasUpdate: boolean, latestVersion?: string, downloadUrl?: string, message?: string}>}
   */
  checkForUpdates: function () {
    var self = this;

    return new Promise(function (resolve) {
      setTimeout(function () {
        var apiUrl = self.GITHUB.releaseApiUrl();

        if (!apiUrl) {
          resolve({
            hasUpdate: false,
            message: "GitHub не настроен. Версия " + self.VERSION
          });
          return;
        }

        // TODO: fetch(apiUrl) → сравнить tag_name с VERSION → downloadUrl из assets
        resolve({
          hasUpdate: false,
          message: "У вас актуальная версия " + self.VERSION
        });
      }, 400);
    });
  },

  /**
   * Заглушка: скачать zip/rar с GitHub и распаковать в папку расширения.
   */
  downloadAndInstall: function (downloadUrl) {
    return new Promise(function (resolve, reject) {
      if (!downloadUrl) {
        reject(new Error("Нет ссылки на обновление"));
        return;
      }
      // TODO: Node.js fs + https, или cep.fs + внешний загрузчик
      reject(new Error("Установка обновлений пока не реализована"));
    });
  }
};

window.addEventListener("load", function () {
  Updater.init();
});
