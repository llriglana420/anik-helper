var RmbgPanel = createBgRemovalPanel({
  screenId: "neural-rmbg",
  apiPath: "/rmbg/remove-bg",
  processLabel: "RMBG-2.0",
  processingText: "RMBG-2.0 обрабатывает изображение…",
  notInstalledText: "Сервер не установлен — нажмите «Установить» (один раз)",
  ids: {
    status: "rmbgServerStatus",
    removeBtn: "rmbgRemoveBg",
    checkBtn: "rmbgCheckServer",
    installBtn: "rmbgInstall",
    progressBox: "rmbgProgressBox",
    progressStep: "rmbgProgressStep",
    progressPct: "rmbgProgressPct",
    progressFill: "rmbgProgressFill",
    progressText: "rmbgProgress"
  },
  exportScript: function (extPath) {
    return 'anikRmbgExportSelected("' + extPath + '")';
  },
  importScript: function (escapedPath, escapedComp) {
    return 'anikRmbgImportResult("' + escapedPath + '", "' + escapedComp + '")';
  },
  getRequestOptions: function () {
    return {
      resolution: parseInt(document.getElementById("rmbgResolution").value, 10),
      refine: document.getElementById("rmbgRefine").checked
    };
  }
});

RmbgPanel.init();