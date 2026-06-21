var NeuroServer = {
  SERVER_URL: "http://127.0.0.1:8765",
  SERVER_VERSION: 13,
  RIFE_MAX_WAIT_MS: 600000,
  MAX_WAIT_MS: 120000,
  POLL_MS: 800,
  _starting: false,
  _pathsReady: false,
  _pythonPath: "",
  _scriptPath: "",
  _serverDir: "",

  init: function () {
    if (typeof require === "undefined") {
      return false;
    }

    var path = require("path");
    var extPath = App.getExtensionPath();
    this._serverDir = path.join(extPath, "server");
    this._pythonPath = path.join(this._serverDir, "venv", "Scripts", "python.exe");
    this._scriptPath = path.join(this._serverDir, "neuro_server.py");
    this._pathsReady = true;
    return true;
  },

  hasNode: function () {
    return typeof require !== "undefined";
  },

  isInstalled: function () {
    if (!this._pathsReady && !this.init()) {
      return false;
    }

    try {
      return require("fs").existsSync(this._pythonPath);
    } catch (e) {
      return false;
    }
  },

  parseJsonResponse: function (res) {
    return res.text().then(function (text) {
      try {
        return JSON.parse(text);
      } catch (e) {
        if (text && text.charAt(0) === "<") {
          throw new Error(
            "Сервер вернул HTML вместо JSON — перезапустите панель или убейте старый python.exe в диспетчере задач (порт 8765)"
          );
        }
        throw new Error("Ответ сервера не JSON: " + (text || "").substring(0, 120));
      }
    });
  },

  ping: function () {
    var self = this;
    return fetch(this.SERVER_URL + "/health", { method: "GET" })
      .then(function (res) {
        return self.parseJsonResponse(res);
      })
      .then(function (data) {
        if (!data.ok) {
          throw new Error("bad health");
        }
        return data;
      });
  },

  waitForReady: function (onProgress) {
    var self = this;
    var started = Date.now();

    return new Promise(function (resolve, reject) {
      function poll() {
        self
          .ping()
          .then(function (data) {
            if (onProgress) {
              onProgress(data);
            }
            resolve(data);
          })
          .catch(function () {
            if (Date.now() - started > self.MAX_WAIT_MS) {
              reject(new Error("Server start timeout"));
              return;
            }

            if (onProgress) {
              onProgress(null);
            }

            setTimeout(poll, self.POLL_MS);
          });
      }

      poll();
    });
  },

  isStaleServer: function (data) {
    return !data || data.version !== this.SERVER_VERSION;
  },

  killPort: function (port) {
    if (typeof require === "undefined") {
      return;
    }

    try {
      var execSync = require("child_process").execSync;
      var out = execSync('netstat -ano -p tcp | findstr /R /C:"' + port + ' .*LISTENING"', {
        encoding: "utf8",
        windowsHide: true
      });
      var pids = {};

      out.split(/\r?\n/).forEach(function (line) {
        var parts = line.trim().split(/\s+/);
        var pid = parts[parts.length - 1];
        if (pid && /^\d+$/.test(pid) && pid !== "0") {
          pids[pid] = true;
        }
      });

      Object.keys(pids).forEach(function (pid) {
        try {
          execSync("taskkill /F /PID " + pid, { windowsHide: true });
        } catch (e) {}
      });
    } catch (e) {}
  },

  spawnServer: function () {
    var spawn = require("child_process").spawn;
    var proc = spawn(this._pythonPath, [this._scriptPath], {
      cwd: this._serverDir,
      detached: true,
      stdio: "ignore",
      windowsHide: true
    });
    proc.unref();
  },

  startFresh: function () {
    var self = this;
    self._starting = true;
    self.killPort(8765);

    try {
      self.spawnServer();
    } catch (e) {
      self._starting = false;
      throw e;
    }

    return self.waitForReady().then(function (data) {
      self._starting = false;
      return data;
    }).catch(function (err) {
      self._starting = false;
      throw err;
    });
  },

  start: function () {
    if (!this._pathsReady && !this.init()) {
      return Promise.reject(new Error("Node.js unavailable in CEP panel"));
    }

    if (this._starting) {
      return this.waitForReady();
    }

    var self = this;

    return this.ping()
      .then(function (data) {
        if (self.isStaleServer(data)) {
          return self.startFresh();
        }
        return data;
      })
      .catch(function () {
        return self.startFresh();
      });
  },

  runSetup: function () {
    if (!this._pathsReady && !this.init()) {
      return false;
    }

    var path = require("path");
    var setupBat = path.join(this._serverDir, "setup.bat");
    var spawn = require("child_process").spawn;

    spawn("cmd.exe", ["/c", "start", "", setupBat], {
      detached: true,
      stdio: "ignore",
      windowsHide: false
    }).unref();

    return true;
  }
};