var BirefPanel = createBgRemovalPanel({

  screenId: "neural-biref",

  apiPath: "/remove-bg",

  processLabel: "BiRefNet",

  processingText: "Нейросеть BiRefNet обрабатывает изображение…",

  notInstalledText: "BiRefNet не установлен — нажмите «Установить» (один раз)",

  ids: {

    status: "birefServerStatus",

    removeBtn: "birefRemoveBg",

    checkBtn: "birefCheckServer",

    installBtn: "birefInstall",

    progressBox: "birefProgressBox",

    progressStep: "birefProgressStep",

    progressPct: "birefProgressPct",

    progressFill: "birefProgressFill",

    progressText: "birefProgress"

  },

  exportScript: function (extPath) {

    return 'anikBirefExportSelected("' + extPath + '")';

  },

  importScript: function (escapedPath, escapedComp) {

    return 'anikBirefImportResult("' + escapedPath + '", "' + escapedComp + '")';

  },

  getRequestOptions: function () {

    return {

      model: document.getElementById("birefModel").value,

      resolution: parseInt(document.getElementById("birefResolution").value, 10),

      refine: document.getElementById("birefRefine").checked

    };

  }

});



NeuroServer.init();

BirefPanel.init();

