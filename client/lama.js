var LamaPanel = createBgRemovalPanel({
  screenId: "neural-lama",
  apiPath: "/lama/inpaint",
  processLabel: "LaMa",
  processingText: "LaMa заполняет область…",
  notInstalledText: "LaMa не установлен — нажмите «Установить» (один раз)",
  ids: {
    status: "lamaServerStatus",
    removeBtn: "lamaRunBtn",
    checkBtn: "lamaCheckServer",
    installBtn: "lamaInstall",
    progressBox: "lamaProgressBox",
    progressStep: "lamaProgressStep",
    progressPct: "lamaProgressPct",
    progressFill: "lamaProgressFill",
    progressText: "lamaProgress"
  },
  exportScript: function () {
    return "anikLamaExportSelected()";
  },
  importScript: function (escapedPath, escapedComp) {
    return 'anikLamaImportResult("' + escapedPath + '", "' + escapedComp + '")';
  }
});

LamaPanel.init();