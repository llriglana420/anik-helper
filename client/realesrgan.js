var RealesrganPanel = createBgRemovalPanel({
  screenId: "neural-realesrgan",
  apiPath: "/realesrgan/upscale",
  processLabel: "Real-ESRGAN",
  processingText: "Real-ESRGAN апскейлит изображение…",
  notInstalledText: "Real-ESRGAN не установлен — нажмите «Установить» (один раз)",
  ids: {
    status: "realesrganServerStatus",
    removeBtn: "realesrganRunBtn",
    checkBtn: "realesrganCheckServer",
    installBtn: "realesrganInstall",
    progressBox: "realesrganProgressBox",
    progressStep: "realesrganProgressStep",
    progressPct: "realesrganProgressPct",
    progressFill: "realesrganProgressFill",
    progressText: "realesrganProgress"
  },
  exportScript: function (extPath) {
    return 'anikRealesrganExportSelected("' + extPath + '")';
  },
  importScript: function (escapedPath, escapedComp) {
    return 'anikRealesrganImportResult("' + escapedPath + '", "' + escapedComp + '")';
  },
  getRequestOptions: function () {
    var model = document.getElementById("realesrganModel").value;
    var opts = {
      model: model,
      outscale: parseFloat(document.getElementById("realesrganScale").value),
      tile: parseInt(document.getElementById("realesrganTile").value, 10),
      face_enhance: document.getElementById("realesrganFaceEnhance").checked
    };
    if (model === "realesr-general-x4v3") {
      opts.denoise_strength = parseFloat(document.getElementById("realesrganDenoise").value);
    }
    return opts;
  }
});

(function () {
  var modelEl = document.getElementById("realesrganModel");
  var denoiseRow = document.getElementById("realesrganDenoiseRow");

  function syncDenoiseRow() {
    if (denoiseRow && modelEl) {
      denoiseRow.hidden = modelEl.value !== "realesr-general-x4v3";
    }
  }

  if (modelEl) {
    modelEl.addEventListener("change", syncDenoiseRow);
    syncDenoiseRow();
  }
})();

RealesrganPanel.init();