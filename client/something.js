var App = {
  LOADER_VIDEO_MS: 4000,
  PANEL_WIDTH: 800,
  PANEL_HEIGHT: 600,
  csInterface: new CSInterface(),
  hostReady: false,
  screenHandlers: {},

  escapeForEval: function (value) {
    return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  },

  getExtensionPath: function () {
    return this.csInterface.getSystemPath(SystemPath.EXTENSION);
  },

  toFileUrl: function (fsPath) {
    var parts = fsPath.replace(/\\/g, "/").split("/");

    for (var i = 0; i < parts.length; i++) {
      parts[i] = encodeURIComponent(parts[i]);
    }

    return "file:///" + parts.join("/");
  },

  initLoaderVideo: function (video, onReady) {
    var extPath = this.getExtensionPath();
    var sources = [
      this.toFileUrl(extPath + "/media/loading_alpha.webm"),
      this.toFileUrl(extPath + "/media/loading_cep.mp4"),
      "../media/loading_alpha.webm",
      "../media/loading_cep.mp4"
    ];
    var index = 0;
    var fallback = document.getElementById("loaderFallback");

    function useFallback(reason) {
      console.warn("Loader video:", reason);
      video.hidden = true;
      if (fallback) {
        fallback.hidden = false;
      }
      onReady(false);
    }

    function trySource() {
      if (index >= sources.length) {
        useFallback("no supported source");
        return;
      }

      var src = sources[index];
      index += 1;

      function onError() {
        video.removeEventListener("error", onError);
        video.removeEventListener("loadeddata", onLoaded);
        trySource();
      }

      function onLoaded() {
        video.removeEventListener("error", onError);
        video.removeEventListener("loadeddata", onLoaded);

        var playPromise = video.play();
        if (playPromise && playPromise.then) {
          playPromise
            .then(function () {
              onReady(true);
            })
            .catch(function (err) {
              useFallback(err && err.message ? err.message : "play blocked");
            });
        } else {
          onReady(true);
        }
      }

      video.addEventListener("error", onError);
      video.addEventListener("loadeddata", onLoaded);
      video.src = src;
      video.load();
    }

    trySource();
  },

  ensureHostReady: function (callback) {
    if (this.hostReady) {
      callback(true);
      return;
    }

    var extPath = this.escapeForEval(this.getExtensionPath());
    var self = this;

    this.csInterface.evalScript('$.evalFile("' + extPath + '/host/something.jsx")', function () {
      self.hostReady = true;
      callback(true);
    });
  },

  registerScreenHandler: function (screenId, handler) {
    this.screenHandlers[screenId] = handler;
  },

  showScreen: function (screenId) {
    var screens = document.querySelectorAll(".screen");

    for (var i = 0; i < screens.length; i++) {
      screens[i].classList.toggle("screen--active", screens[i].id === "screen-" + screenId);
    }

    if (this.screenHandlers[screenId]) {
      this.screenHandlers[screenId]();
    }
  },

  initNavigation: function () {
    var self = this;

    document.querySelectorAll("[data-screen]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        self.showScreen(btn.getAttribute("data-screen"));
      });
    });
  },

  initLoader: function () {
    var loader = document.getElementById("loader");
    var app = document.getElementById("app");
    var video = document.getElementById("loaderVideo");
    var start = Date.now();
    var self = this;
    var hostReady = false;
    var videoFinished = false;

    function tryHideLoader() {
      if (!hostReady || !videoFinished) {
        return;
      }

      var elapsed = Date.now() - start;
      var delay = Math.max(0, self.LOADER_VIDEO_MS - elapsed);

      setTimeout(function () {
        if (video) {
          video.pause();
        }

        loader.classList.add("loader--hidden");
        app.classList.remove("app--hidden");

        loader.addEventListener("transitionend", function onEnd() {
          loader.removeEventListener("transitionend", onEnd);
          loader.remove();
        });
      }, delay);
    }

    this.ensureHostReady(function () {
      hostReady = true;
      tryHideLoader();
    });

    if (video) {
      video.addEventListener("ended", function () {
        videoFinished = true;
        tryHideLoader();
      });

      this.initLoaderVideo(video, function (ok) {
        if (!ok) {
          videoFinished = true;
          tryHideLoader();
        }
      });
    } else {
      videoFinished = true;
    }

    setTimeout(function () {
      videoFinished = true;
      tryHideLoader();
    }, this.LOADER_VIDEO_MS);
  },

  initPanelSize: function () {
    this.csInterface.resizeContent(this.PANEL_WIDTH, this.PANEL_HEIGHT);
  },

  init: function () {
    this.initPanelSize();
    this.initNavigation();
    this.initLoader();
  }
};

window.addEventListener("load", function () {
  App.init();
});
