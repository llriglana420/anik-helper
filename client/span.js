var SpanPanel = createBgRemovalPanel({
  screenId: "neural-span",
  apiPath: "/span/upscale",
  processLabel: "SPAN",
  processingText: "SPAN апскейлит изображение…",
  notInstalledText: "SPAN не установлен — нажмите «Установить» (один раз)",
  ids: {
    status: "spanServerStatus",
    removeBtn: "spanRunBtn",
    checkBtn: "spanCheckServer",
    installBtn: "spanInstall",
    progressBox: "spanProgressBox",
    progressStep: "spanProgressStep",
    progressPct: "spanProgressPct",
    progressFill: "spanProgressFill",
    progressText: "spanProgress"
  },
  exportScript: function (extPath) {
    return 'anikSpanExportSelected("' + extPath + '")';
  },
  importScript: function (escapedPath, escapedComp) {
    return 'anikSpanImportResult("' + escapedPath + '", "' + escapedComp + '")';
  },
  getRequestOptions: function () {
    return {
      model: document.getElementById("spanModel").value,
      tile: parseInt(document.getElementById("spanTile").value, 10)
    };
  }
});

SpanPanel.init();