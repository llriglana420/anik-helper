var SystemPath = {
  EXTENSION: "extension"
};

function CSInterface() {}

CSInterface.prototype.getOSInformation = function () {
  var userAgent = window.navigator.userAgent;
  if (userAgent.indexOf("Windows") >= 0) {
    return "Windows";
  }
  if (userAgent.indexOf("Mac") >= 0) {
    return "Mac";
  }
  return "Unknown";
};

CSInterface.prototype.getSystemPath = function (pathType) {
  var path = decodeURI(window.__adobe_cep__.getSystemPath(pathType));
  var os = this.getOSInformation();

  if (os.indexOf("Windows") >= 0) {
    path = path.replace(/^file:\/{3}/, "");
    path = path.replace(/^file:/, "");
    path = path.replace(/^\//, "");
    path = path.replace(/\//g, "\\");
  }

  return path;
};

CSInterface.prototype.resizeContent = function (width, height) {
  if (window.__adobe_cep__) {
    window.__adobe_cep__.resizeContent(width, height);
  }
};

CSInterface.prototype.evalScript = function (script, callback) {
  if (!callback) {
    callback = function () {};
  }

  if (window.__adobe_cep__) {
    window.__adobe_cep__.evalScript(script, callback);
  } else {
    callback("EvalScript error.");
  }
};
