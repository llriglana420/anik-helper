(function () {
  var SCRIPTS_FOLDER = "sripts_t2";
  var MNP_SCRIPT_NAME = "MNP_TSL_v01";

  function isMnpScriptPath(relativePath) {
    return relativePath.indexOf(MNP_SCRIPT_NAME) !== -1;
  }

  function resolveMnpScriptFile(root) {
    var candidates = [
      root + "/" + SCRIPTS_FOLDER + "/" + MNP_SCRIPT_NAME + ".jsxbin",
      root + "/" + SCRIPTS_FOLDER + "/" + MNP_SCRIPT_NAME + ".jsx"
    ];
    var i;

    for (i = 0; i < candidates.length; i++) {
      var candidate = new File(candidates[i]);
      if (candidate.exists) {
        return candidate;
      }
    }

    return new File(candidates[0]);
  }

  function pushScriptFiles(files, target, seen) {
    var i;

    if (!files) {
      return;
    }

    if (!(files instanceof Array)) {
      files = [files];
    }

    for (i = 0; i < files.length; i++) {
      var item = files[i];
      if (!(item instanceof File)) {
        continue;
      }

      if (seen[item.name]) {
        continue;
      }

      seen[item.name] = true;
      target.push(item);
    }
  }

  function toJSON(value) {
    if (value === null || value === undefined) {
      return "null";
    }

    if (typeof value === "string") {
      return '"' + value.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"';
    }

    if (typeof value === "number" || typeof value === "boolean") {
      return String(value);
    }

    if (value instanceof Array) {
      var items = [];
      for (var i = 0; i < value.length; i++) {
        items.push(toJSON(value[i]));
      }
      return "[" + items.join(",") + "]";
    }

    if (typeof value === "object") {
      var pairs = [];
      for (var key in value) {
        if (value.hasOwnProperty(key)) {
          pairs.push(toJSON(key) + ":" + toJSON(value[key]));
        }
      }
      return "{" + pairs.join(",") + "}";
    }

    return "null";
  }

  function normalizeRoot(extensionRoot) {
    var folder = new Folder(extensionRoot);
    return folder.fsName;
  }

  function listScriptsInFolder(extensionRoot) {
    var root = normalizeRoot(extensionRoot);
    var folder = new Folder(root + "/" + SCRIPTS_FOLDER);

    if (!folder.exists) {
      return toJSON({ ok: false, error: "Папка не найдена: " + folder.fsName, scripts: [] });
    }

    var files = [];
    var seen = {};
    pushScriptFiles(folder.getFiles("*.jsx"), files, seen);
    pushScriptFiles(folder.getFiles("*.jsxbin"), files, seen);
    var result = [];

    for (var i = 0; i < files.length; i++) {
      result.push({
        file: SCRIPTS_FOLDER + "/" + files[i].name,
        label: files[i].name.replace(/\.(jsxbin|jsx)$/i, "").replace(/_/g, " ")
      });
    }

    result.sort(function (a, b) {
      return a.label > b.label ? 1 : a.label < b.label ? -1 : 0;
    });

    return toJSON({ ok: true, scripts: result });
  }

  function runExternalScript(extensionRoot, relativePath) {
    var root = normalizeRoot(extensionRoot);
    var scriptFile = new File(root + "/" + relativePath);

    if (!scriptFile.exists) {
      return toJSON({ ok: false, error: "Файл не найден: " + scriptFile.fsName });
    }

    try {
      if (isMnpScriptPath(relativePath)) {
        return toJSON({ ok: false, error: "Используйте панель MNP в расширении" });
      }
      $.evalFile(scriptFile);
      return toJSON({ ok: true });
    } catch (e) {
      return toJSON({ ok: false, error: e.toString() });
    }
  }

  function listAssetFiles(extensionRoot, relativeFolder) {
    var root = normalizeRoot(extensionRoot);
    var folderPath = root + "/" + relativeFolder;
    folderPath = folderPath.replace(/\//g, "\\");
    var folder = new Folder(folderPath);

    if (!folder.exists) {
      return toJSON({
        ok: true,
        files: [],
        folder: relativeFolder,
        searchedPath: folder.fsName,
        hint: "Папка не существует"
      });
    }

    var all = folder.getFiles("*.ai");
    if (!all || all.length === 0) {
      all = folder.getFiles();
    }
    if (!all) {
      all = [];
    }

    var result = [];

    for (var i = 0; i < all.length; i++) {
      var item = all[i];
      if (!item || !item.name) {
        continue;
      }
      if (item instanceof Folder) {
        continue;
      }

      result.push({
        name: item.name,
        path: relativeFolder + "/" + item.name
      });
    }

    result.sort(function (a, b) {
      return a.name > b.name ? 1 : a.name < b.name ? -1 : 0;
    });

    return toJSON({
      ok: true,
      files: result,
      folder: relativeFolder,
      searchedPath: folder.fsName
    });
  }

  function capitalizeStyleKey(styleKey) {
    if (styleKey === "ultrabold") {
      return "UltraBold";
    }
    return styleKey.charAt(0).toUpperCase() + styleKey.slice(1);
  }

  function parseFontFileName(fileName) {
    var base = fileName.replace(/\.(otf|ttf|woff|woff2)$/i, "");
    var splitAt = base.lastIndexOf("_");

    if (splitAt === -1) {
      return { familyKey: base, styleKey: "regular" };
    }

    return {
      familyKey: base.substring(0, splitAt),
      styleKey: base.substring(splitAt + 1).toLowerCase()
    };
  }

  function getFontMeta(familyKey, styleKey) {
    var FONT_FAMILY_NAMES = {
      gteestiprodisplay: "GT Eesti Pro Display"
    };
    var FONT_STYLE_LABELS = {
      thin: "Thin",
      light: "Light",
      regular: "Regular",
      medium: "Medium",
      bold: "Bold",
      ultrabold: "UltraBold",
      black: "Black"
    };
    var GTEESTI_POSTSCRIPT = {
      thin: "GTEestiProDisplay-Thin",
      light: "GTEestiProDisplay-Light",
      regular: "GTEestiProDisplay-Regular",
      medium: "GTEestiProDisplay-Medium",
      bold: "GTEestiProDisplay-Bold",
      ultrabold: "GTEestiProDisplay-UltraBold"
    };
    var GTEESTI_REGISTRY = {
      thin: "GT Eesti Pro Display Thin (OpenType)",
      light: "GT Eesti Pro Display Light (OpenType)",
      regular: "GT Eesti Pro Display (OpenType)",
      medium: "GT Eesti Pro Display Medium (OpenType)",
      bold: "GT Eesti Pro Display Bold (OpenType)",
      ultrabold: "GT Eesti Pro Display UltraBold (OpenType)"
    };

    var familyName = FONT_FAMILY_NAMES[familyKey] || familyKey.replace(/_/g, " ");
    var styleName = FONT_STYLE_LABELS[styleKey] || capitalizeStyleKey(styleKey);
    var postScriptName = "";
    var registryName = familyName + " " + styleName + " (OpenType)";

    if (familyKey === "gteestiprodisplay") {
      postScriptName = GTEESTI_POSTSCRIPT[styleKey] || ("GTEestiProDisplay-" + styleName);
      if (GTEESTI_REGISTRY[styleKey]) {
        registryName = GTEESTI_REGISTRY[styleKey];
      }
    }

    return {
      postScriptName: postScriptName,
      familyName: familyName,
      styleName: styleName,
      registryName: registryName
    };
  }

  function refreshHostFonts() {
    try {
      if (app.fonts && app.fonts.pollForAndPushNonSystemFontFoldersChanges) {
        app.fonts.pollForAndPushNonSystemFontFoldersChanges();
      }
    } catch (ignore) {}
  }

  function tryInstallAdobeCommonFont(fontFile) {
    var adobeFontsFolder = new Folder("C:/Program Files/Common Files/Adobe/Fonts");

    try {
      if (!adobeFontsFolder.exists) {
        adobeFontsFolder.create();
      }
    } catch (ignore) {
      return false;
    }

    if (!adobeFontsFolder.exists) {
      return false;
    }

    var adobeDest = new File(adobeFontsFolder.fsName + "/" + fontFile.name);

    if (adobeDest.exists) {
      return true;
    }

    try {
      return fontFile.copy(adobeDest);
    } catch (ignore2) {
      return false;
    }
  }

  function installAssetFontFile(extensionRoot, fontFile, meta) {
    var installedNow = false;
    var destFile;

    if ($.os.indexOf("Windows") !== -1) {
      var localAppData = $.getenv("LOCALAPPDATA");

      if (!localAppData) {
        return { ok: false, error: "Не удалось определить папку LOCALAPPDATA" };
      }

      var destFolder = new Folder(localAppData + "/Microsoft/Windows/Fonts");

      if (!destFolder.exists && !destFolder.create()) {
        return { ok: false, error: "Не удалось создать папку шрифтов Windows" };
      }

      destFile = new File(destFolder.fsName + "/" + fontFile.name);

      if (!destFile.exists) {
        if (!fontFile.copy(destFile)) {
          return { ok: false, error: "Не удалось скопировать шрифт в профиль Windows" };
        }
        installedNow = true;
      }

      try {
        var regCmd =
          'reg add "HKCU\\Software\\Microsoft\\Windows NT\\CurrentVersion\\Fonts" /v "' +
          meta.registryName.replace(/"/g, "") +
          '" /t REG_SZ /d "' +
          fontFile.name +
          '" /f';
        system.callSystem(regCmd);
      } catch (regErr) {}

      try {
        var loadScript = new File(normalizeRoot(extensionRoot) + "/host/load_font.ps1");
        if (loadScript.exists) {
          system.callSystem(
            'powershell -NoProfile -ExecutionPolicy Bypass -File "' +
              loadScript.fsName +
              '" -FontPath "' +
              destFile.fsName.replace(/"/g, "") +
              '"'
          );
        }
      } catch (loadErr) {}
    } else {
      var macFontsFolder = new Folder(Folder.userData.parent.fsName + "/Library/Fonts");

      if (!macFontsFolder.exists && !macFontsFolder.create()) {
        return { ok: false, error: "Не удалось создать ~/Library/Fonts" };
      }

      destFile = new File(macFontsFolder.fsName + "/" + fontFile.name);

      if (!destFile.exists) {
        if (!fontFile.copy(destFile)) {
          return { ok: false, error: "Не удалось скопировать шрифт в ~/Library/Fonts" };
        }
        installedNow = true;
      }
    }

    if (tryInstallAdobeCommonFont(fontFile)) {
      refreshHostFonts();
    }

    return {
      ok: true,
      installed: installedNow,
      path: destFile ? destFile.fsName : fontFile.fsName
    };
  }

  function resolveFontObject(meta) {
    if (!app.fonts) {
      return null;
    }

    var matches = [];
    var attempt;

    for (attempt = 0; attempt < 5; attempt++) {
      try {
        if (app.fonts.getFontsByPostScriptName && meta.postScriptName) {
          matches = app.fonts.getFontsByPostScriptName(meta.postScriptName) || [];
          if (matches.length) {
            return matches[0];
          }
        }

        if (app.fonts.getFontsByFamilyNameAndStyleName) {
          matches = app.fonts.getFontsByFamilyNameAndStyleName(meta.familyName, meta.styleName) || [];
          if (matches.length) {
            return matches[0];
          }
        }
      } catch (ignore) {}

      refreshHostFonts();

      var waitUntil = new Date().getTime() + 120;
      while (new Date().getTime() < waitUntil) {}
    }

    return null;
  }

  function applyFontMetaToTextDoc(textDoc, meta) {
    var fontObject = resolveFontObject(meta);
    var postScriptName = meta.postScriptName;

    if (fontObject) {
      postScriptName = fontObject.postScriptName || meta.postScriptName;
      try {
        textDoc.fontObject = fontObject;
      } catch (ignore) {}
    }

    if (!postScriptName) {
      throw new Error("Не удалось определить PostScript-имя шрифта");
    }

    textDoc.font = postScriptName;
  }

  function listFontFamilies(extensionRoot, relativeFolder) {
    var FONT_STYLE_ORDER = ["thin", "light", "regular", "medium", "bold", "ultrabold", "black"];
    var FONT_STYLE_LABELS = {
      thin: "Thin",
      light: "Light",
      regular: "Regular",
      medium: "Medium",
      bold: "Bold",
      ultrabold: "Ultra Bold",
      black: "Black"
    };
    var FONT_FAMILY_NAMES = {
      gteestiprodisplay: "GT Eesti Pro Display"
    };

    function styleSortIndex(styleKey) {
      for (var s = 0; s < FONT_STYLE_ORDER.length; s++) {
        if (FONT_STYLE_ORDER[s] === styleKey) {
          return s;
        }
      }
      return 999;
    }

    function formatFamilyName(familyKey) {
      if (FONT_FAMILY_NAMES[familyKey]) {
        return FONT_FAMILY_NAMES[familyKey];
      }
      return familyKey.replace(/_/g, " ");
    }

    var root = normalizeRoot(extensionRoot);
    var folderPath = root + "/" + relativeFolder;
    folderPath = folderPath.replace(/\//g, "\\");
    var folder = new Folder(folderPath);

    if (!folder.exists) {
      return toJSON({
        ok: true,
        families: [],
        folder: relativeFolder,
        searchedPath: folder.fsName,
        hint: "Папка не существует"
      });
    }

    var otf = folder.getFiles("*.otf");
    var ttf = folder.getFiles("*.ttf");
    var all = [];

    function pushFiles(files) {
      if (!files) {
        return;
      }
      if (files instanceof Array) {
        for (var f = 0; f < files.length; f++) {
          all.push(files[f]);
        }
        return;
      }
      all.push(files);
    }

    pushFiles(otf);
    pushFiles(ttf);

    var grouped = {};
    var i;

    for (i = 0; i < all.length; i++) {
      var item = all[i];
      if (!item || !item.name || item instanceof Folder) {
        continue;
      }

      var base = item.name.replace(/\.(otf|ttf|woff|woff2)$/i, "");
      var splitAt = base.lastIndexOf("_");
      var familyKey = splitAt === -1 ? base : base.substring(0, splitAt);
      var styleKey = splitAt === -1 ? "regular" : base.substring(splitAt + 1).toLowerCase();
      var meta = getFontMeta(familyKey, styleKey);

      if (!grouped[familyKey]) {
        grouped[familyKey] = {
          id: familyKey,
          name: formatFamilyName(familyKey),
          styles: []
        };
      }

      grouped[familyKey].styles.push({
        id: styleKey,
        label: FONT_STYLE_LABELS[styleKey] || styleKey,
        path: relativeFolder + "/" + item.name,
        file: item.name,
        postScriptName: meta.postScriptName,
        familyName: meta.familyName,
        styleName: meta.styleName
      });
    }

    var families = [];
    for (var key in grouped) {
      if (grouped.hasOwnProperty(key)) {
        grouped[key].styles.sort(function (a, b) {
          return styleSortIndex(a.id) - styleSortIndex(b.id);
        });
        families.push(grouped[key]);
      }
    }

    families.sort(function (a, b) {
      return a.name > b.name ? 1 : a.name < b.name ? -1 : 0;
    });

    return toJSON({
      ok: true,
      families: families,
      folder: relativeFolder,
      searchedPath: folder.fsName
    });
  }

  function applyAssetFont(extensionRoot, relativePath) {
    var root = normalizeRoot(extensionRoot);
    var fontFile = new File(root + "/" + relativePath.replace(/\//g, "/"));

    if (!fontFile.exists) {
      return toJSON({ ok: false, error: "Файл не найден: " + fontFile.fsName });
    }

    var parsed = parseFontFileName(fontFile.name);
    var meta = getFontMeta(parsed.familyKey, parsed.styleKey);
    var installResult = installAssetFontFile(root, fontFile, meta);

    if (!installResult.ok) {
      return toJSON(installResult);
    }

    var comp = app.project.activeItem;
    if (!(comp instanceof CompItem)) {
      return toJSON({ ok: false, error: "Откройте композицию" });
    }

    if (!comp.selectedLayers || comp.selectedLayers.length === 0) {
      return toJSON({ ok: false, error: "Выберите текстовый слой" });
    }

    app.beginUndoGroup("Apply Font");

    try {
      var applied = 0;
      var lastDoc = null;
      var li;

      for (li = 0; li < comp.selectedLayers.length; li++) {
        var textLayer = comp.selectedLayers[li];
        var textProp;

        try {
          textProp = textLayer.property("ADBE Text Properties").property("ADBE Text Document");
        } catch (ignore) {
          continue;
        }

        var textDoc = textProp.value;
        applyFontMetaToTextDoc(textDoc, meta);
        textProp.setValue(textDoc);
        lastDoc = textProp.value;
        applied++;
      }

      app.endUndoGroup();

      if (applied === 0) {
        return toJSON({ ok: false, error: "Среди выбранных слоёв нет текстовых" });
      }

      return toJSON({
        ok: true,
        applied: applied,
        installed: installResult.installed,
        font: lastDoc.font,
        family: lastDoc.fontFamily,
        style: lastDoc.fontStyle,
        file: fontFile.name,
        postScriptName: meta.postScriptName
      });
    } catch (err) {
      app.endUndoGroup();
      return toJSON({ ok: false, error: err.toString() });
    }
  }

  function importAssetFile(extensionRoot, relativePath) {
    var root = normalizeRoot(extensionRoot);
    var file = new File(root + "/" + relativePath);

    if (!file.exists) {
      return toJSON({ ok: false, error: "Файл не найден: " + file.fsName });
    }

    try {
      var importOptions = new ImportOptions(file);

      if (importOptions.canImportAs(ImportAsType.COMP)) {
        importOptions.importAs = ImportAsType.COMP;
      } else if (importOptions.canImportAs(ImportAsType.FOOTAGE)) {
        importOptions.importAs = ImportAsType.FOOTAGE;
      }

      app.project.importFile(importOptions);
      return toJSON({ ok: true, name: file.name });
    } catch (e) {
      return toJSON({ ok: false, error: e.toString() });
    }
  }

  function loadMnpScript(extensionRoot) {
    if ($.global.anikMnpRunAction && $.global.anikMnpGetInfo) {
      return $.global.anikMnpGetInfo();
    }

    var root = normalizeRoot(extensionRoot);
    var scriptFile = resolveMnpScriptFile(root);

    if (!scriptFile.exists) {
      return toJSON({ ok: false, error: "Файл не найден: " + scriptFile.fsName });
    }

    try {
      $.global.ANIK_CEP_MODE = true;
      $.evalFile(scriptFile);
      $.global.anikMnpLoaded = true;

      if (!$.global.anikMnpGetInfo) {
        return toJSON({ ok: false, error: "MNP API не зарегистрирован" });
      }

      return $.global.anikMnpGetInfo();
    } catch (e) {
      return toJSON({ ok: false, error: e.toString() });
    }
  }

  function mnpAction(extensionRoot, action, paramsJson) {
    if (!$.global.anikMnpRunAction) {
      loadMnpScript(extensionRoot);
    }

    if (!$.global.anikMnpRunAction) {
      return toJSON({ ok: false, error: "MNP скрипт не загружен" });
    }

    try {
      return $.global.anikMnpRunAction(action, paramsJson || "");
    } catch (e) {
      return toJSON({ ok: false, error: e.toString() });
    }
  }

  function getBirefTempDir(extensionRoot) {
    var dir = new Folder(normalizeRoot(extensionRoot) + "/temp/biref");
    if (!dir.exists) {
      dir.create();
    }
    return dir.fsName;
  }

  function sanitizeFileName(name) {
    return String(name)
      .replace(/[\\\/\:\*\?\"\<\>\|]/g, "_")
      .replace(/\s+/g, "_")
      .replace(/_+/g, "_");
  }

  function isStillImagePath(filePath) {
    var ext = filePath.split(".").pop().toLowerCase();
    return ext === "png" || ext === "jpg" || ext === "jpeg" || ext === "webp";
  }

  function getFileBaseName(filePath) {
    var fileName = filePath.split(/[\\\/]/).pop();
    var dot = fileName.lastIndexOf(".");
    if (dot > 0) {
      fileName = fileName.substring(0, dot);
    }
    return sanitizeFileName(fileName);
  }

  function waitForFileReady(outFile, minBytes, maxAttempts) {
    var attempts = maxAttempts || 40;
    var minSize = minBytes || 64;
    var path = outFile.fsName;
    var i;
    var f;

    for (i = 0; i < attempts; i++) {
      f = new File(path);
      if (f.exists && f.length >= minSize) {
        return true;
      }
      $.sleep(50);
    }

    f = new File(path);
    return f.exists && f.length >= minSize;
  }

  function exportCompFramePng(comp, time, outFile) {
    if (outFile.parent && !outFile.parent.exists) {
      outFile.parent.create();
    }
    comp.openInViewer();
    comp.saveFrameToPng(time, new File(outFile.fsName));
    return waitForFileReady(outFile, 64, 40);
  }

  function exportLayerSoloFrame(comp, targetLayer, outFile) {
    var saved = [];
    var i;

    comp.openInViewer();

    for (i = 1; i <= comp.numLayers; i++) {
      var layer = comp.layer(i);
      saved.push({ layer: layer, enabled: layer.enabled });
      layer.enabled = layer === targetLayer;
    }

    try {
      return exportCompFramePng(comp, comp.time, outFile);
    } finally {
      for (i = 0; i < saved.length; i++) {
        saved[i].layer.enabled = saved[i].enabled;
      }
    }
  }

  function soloOnlyLayers(comp, layerIndexes) {
    var saved = [];
    var lookup = {};
    var i;
    var j;

    for (j = 0; j < layerIndexes.length; j++) {
      lookup[layerIndexes[j]] = true;
    }

    for (i = 1; i <= comp.numLayers; i++) {
      var lyr = comp.layer(i);
      saved.push({ layer: lyr, enabled: lyr.enabled });
      lyr.enabled = !!lookup[lyr.index];
    }

    return saved;
  }

  function restoreSoloLayers(saved) {
    var i;

    for (i = 0; i < saved.length; i++) {
      saved[i].layer.enabled = saved[i].enabled;
    }
  }

  function clearLayerMasks(layer) {
    if (!layer) {
      return;
    }

    try {
      var masks = layer.property("ADBE Mask Parade");

      if (!masks) {
        return;
      }

      while (masks.numProperties > 0) {
        masks.property(1).remove();
      }
    } catch (e) {
      // Ignore — temp-comp export will fall back to solo frame.
    }
  }

  function layerHasMasks(layer) {
    try {
      var masks = layer.property("ADBE Mask Parade");
      return !!(masks && masks.numProperties > 0);
    } catch (e) {
      return false;
    }
  }

  function writeJsonFile(outFile, data) {
    if (outFile.parent && !outFile.parent.exists) {
      outFile.parent.create();
    }

    outFile.encoding = "UTF-8";
    if (!outFile.open("w")) {
      return false;
    }

    outFile.write(toJSON(data));
    outFile.close();
    return waitForFileReady(outFile, 8, 20);
  }

  function propAtTime(prop, time) {
    if (!prop) {
      return null;
    }

    try {
      return prop.valueAtTime(time, false);
    } catch (e1) {
      try {
        return prop.value;
      } catch (e2) {
        return null;
      }
    }
  }

  function layerPointToComp(layer, point, time) {
    var x = point[0];
    var y = point[1];
    var current = layer;

    while (current && current.transform) {
      var t = current.transform;
      var anchor = propAtTime(t.anchorPoint, time) || [0, 0];
      var position = propAtTime(t.position, time) || [0, 0];
      var scale = propAtTime(t.scale, time) || [100, 100];
      var rotation = 0;
      var rotProp = t.rotation;

      if (rotProp) {
        rotation = propAtTime(rotProp, time) || 0;
      }

      x -= anchor[0];
      y -= anchor[1];
      x *= scale[0] / 100.0;
      y *= scale[1] / 100.0;

      if (rotation) {
        var rad = rotation * Math.PI / 180.0;
        var cos = Math.cos(rad);
        var sin = Math.sin(rad);
        var rx = x * cos - y * sin;
        var ry = x * sin + y * cos;
        x = rx;
        y = ry;
      }

      x += position[0];
      y += position[1];

      if (!current.parent || current.parent instanceof CompItem) {
        break;
      }

      current = current.parent;
    }

    return [x, y];
  }

  function collectLamaMaskData(comp, layer) {
    var masksProp = layer.property("ADBE Mask Parade");
    var masks = [];
    var i;
    var v;
    var time = comp.time;

    for (i = 1; i <= masksProp.numProperties; i++) {
      var mask = masksProp.property(i);
      var shapeProp = mask.property("ADBE Mask Shape");
      var shape = propAtTime(shapeProp, time);
      var verts = [];

      if (!shape || !shape.vertices) {
        continue;
      }

      for (v = 0; v < shape.vertices.length; v++) {
        verts.push(layerPointToComp(layer, shape.vertices[v], time));
      }

      if (verts.length === 0) {
        continue;
      }

      masks.push({
        mode: mask.maskMode,
        vertices: verts,
        closed: !!shape.closed
      });
    }

    return {
      width: comp.width,
      height: comp.height,
      masks: masks
    };
  }

  function exportLamaMaskJson(comp, layer, outFile) {
    var data = collectLamaMaskData(comp, layer);

    if (!data.masks || data.masks.length === 0) {
      return false;
    }

    return writeJsonFile(outFile, data);
  }

  function exportLayerInTempComp(mainComp, layer, outFile, removeMasks) {
    var temp = null;
    var copied = null;
    var i;

    try {
      temp = app.project.items.addComp(
        "Anik_LaMa_tmp_" + new Date().getTime(),
        mainComp.width,
        mainComp.height,
        mainComp.pixelAspect,
        mainComp.duration,
        mainComp.frameRate
      );
      temp.time = mainComp.time;

      layer.copyToComp(temp);
      copied = temp.layer(1);
      if (removeMasks) {
        clearLayerMasks(copied);
      }

      for (i = 1; i <= temp.numLayers; i++) {
        temp.layer(i).enabled = temp.layer(i).index === copied.index;
      }

      return exportCompFramePng(temp, mainComp.time, outFile);
    } finally {
      if (temp) {
        temp.remove();
      }
    }
  }

  function exportContentForInpaint(comp, layer, outFile) {
    var dup = null;
    var saved = [];

    try {
      dup = layer.duplicate();
      clearLayerMasks(dup);
      saved = soloOnlyLayers(comp, [dup.index]);
      if (exportCompFramePng(comp, comp.time, outFile)) {
        return true;
      }
    } finally {
      restoreSoloLayers(saved);
      if (dup) {
        dup.remove();
      }
    }

    if (exportLayerInTempComp(comp, layer, outFile, true)) {
      return true;
    }

    return exportLayerSoloFrame(comp, layer, outFile);
  }

  function saveLayerEnabledStates(comp) {
    var saved = [];
    var i;

    for (i = 1; i <= comp.numLayers; i++) {
      var layer = comp.layer(i);
      saved.push({ layer: layer, enabled: layer.enabled });
    }

    return saved;
  }

  function restoreLayerEnabledStates(saved) {
    var i;

    for (i = 0; i < saved.length; i++) {
      saved[i].layer.enabled = saved[i].enabled;
    }
  }

  function soloLayer(comp, targetLayer) {
    var i;

    for (i = 1; i <= comp.numLayers; i++) {
      comp.layer(i).enabled = comp.layer(i) === targetLayer;
    }
  }

  function applyPngSequenceOutputModule(outputModule, outputFile) {
    var templates = outputModule.templates;
    var i;
    var applied = false;

    for (i = 0; i < templates.length; i++) {
      var name = templates[i];
      if (name.indexOf("PNG") !== -1 || name.indexOf("png") !== -1) {
        outputModule.applyTemplate(name);
        applied = true;
        break;
      }
    }

    if (!applied) {
      return false;
    }

    outputModule.file = outputFile;
    return true;
  }

  function findCompByName(name) {
    var i;
    for (i = 1; i <= app.project.numItems; i++) {
      var item = app.project.item(i);
      if (item instanceof CompItem && item.name === name) {
        return item;
      }
    }
    return null;
  }

  function findFolderInParent(parent, name) {
    var i;
    for (i = 1; i <= parent.numItems; i++) {
      var item = parent.item(i);
      if (item instanceof FolderItem && item.name === name) {
        return item;
      }
    }
    return null;
  }

  function getNeuralProjectDir(folderName) {
    if (!app.project.file) {
      return null;
    }

    var dir = new Folder(app.project.file.parent.fsName + "/" + folderName);

    if (!dir.exists) {
      dir.create();
    }

    return dir.fsName;
  }

  function getOrCreateNeuralProjectFolder(folderName) {
    var existing = findFolderInParent(app.project.rootFolder, folderName);
    if (existing) {
      return existing;
    }
    return app.project.items.addFolder(folderName);
  }

  function stripOutputSuffix(name, tag) {
    var i;
    var marker = tag + "_";
    var lowerName = name.toLowerCase();
    var markerLower = marker.toLowerCase();
    var pos = lowerName.lastIndexOf(markerLower);

    if (pos !== -1) {
      var tail = name.substring(pos + marker.length);
      var isNumber = tail.length > 0;

      for (i = 0; i < tail.length; i++) {
        var ch = tail.charAt(i);
        if (ch < "0" || ch > "9") {
          isNumber = false;
          break;
        }
      }

      if (isNumber) {
        name = name.substring(0, pos);
      }
    }

    lowerName = name.toLowerCase();
    if (lowerName.length >= tag.length && lowerName.substring(lowerName.length - tag.length) === tag.toLowerCase()) {
      name = name.substring(0, name.length - tag.length);
    }

    while (name.length > 0 && name.charAt(name.length - 1) === "_") {
      name = name.substring(0, name.length - 1);
    }

    return name;
  }

  function getNeuralOriginalBaseName(layer, inputPath, usedSource, tag) {
    var raw;

    if (usedSource) {
      raw = getFileBaseName(inputPath);
    } else {
      raw = sanitizeFileName(layer.name);
    }

    raw = stripOutputSuffix(raw, "_biref");
    raw = stripOutputSuffix(raw, "_rmbg");
    raw = stripOutputSuffix(raw, "_rife_v425");
    raw = stripOutputSuffix(raw, "_rife_v49");
    raw = stripOutputSuffix(raw, "_rife_v46");
    return raw;
  }

  function padFrameIndex(num, width) {
    var s = String(num);
    while (s.length < width) {
      s = "0" + s;
    }
    return s;
  }

  function getRifeModeConfig() {
    return {
      diskFolder: "rife",
      aeFolder: "RIFE",
      saveError: "Сохраните проект (.aep) — кадры RIFE сохраняются в папку rife рядом с проектом"
    };
  }

  function getRifeVersionTag(version) {
    if (version === "v4.9") {
      return "_rife_v49";
    }
    return "_rife_v425";
  }

  function getRifeTimeRange(comp, layer) {
    var waStart = comp.workAreaStart;
    var waEnd = comp.workAreaStart + comp.workAreaDuration;
    var layerStart = layer.inPoint;
    var layerEnd = layer.outPoint;
    var startTime = Math.max(waStart, layerStart);
    var endTime = Math.min(waEnd, layerEnd);

    if (endTime <= startTime + comp.frameDuration * 0.5) {
      return {
        ok: false,
        error: "Слой не виден в Work Area. Проверьте in/out слоя и рабочую область композиции."
      };
    }

    return { ok: true, startTime: startTime, endTime: endTime };
  }

  function exportLayerSequence(comp, targetLayer, startTime, endTime, outDir) {
    var fps = comp.frameRate;
    var frameDur = comp.frameDuration;
    var startFrame = Math.floor(startTime / frameDur + 0.00001);
    var endFrame = Math.floor((endTime - frameDur * 0.5) / frameDur + 0.00001);

    if (endFrame < startFrame) {
      endFrame = startFrame;
    }

    var frameCount = endFrame - startFrame + 1;

    if (frameCount < 2) {
      return {
        ok: false,
        error: "Нужно минимум 2 кадра в Work Area. Расширьте рабочую область."
      };
    }

    var outFolder = new Folder(outDir);
    if (!outFolder.exists) {
      outFolder.create();
    }

    var savedTime = comp.time;
    var savedWAStart = comp.workAreaStart;
    var savedWADuration = comp.workAreaDuration;
    var savedLayers = saveLayerEnabledStates(comp);
    var rqItem = null;

    try {
      comp.openInViewer();
      soloLayer(comp, targetLayer);

      comp.workAreaStart = startTime;
      comp.workAreaDuration = endTime - startTime;

      rqItem = app.project.renderQueue.items.add(comp);
      rqItem.timeSpanStart = startTime;
      rqItem.timeSpanDuration = endTime - startTime;

      var outputPath = new File(outFolder.fsName + "/[#####].png");
      if (!applyPngSequenceOutputModule(rqItem.outputModule(1), outputPath)) {
        return {
          ok: false,
          error: "Не найден шаблон Output Module «PNG Sequence». Добавьте его в Render Queue AE."
        };
      }

      app.project.renderQueue.render();

      if (rqItem.status !== RQItemStatus.DONE) {
        return {
          ok: false,
          error: "Рендер прерван или завершился с ошибкой (статус " + rqItem.status + ")"
        };
      }

      var rendered = outFolder.getFiles("*.png");
      if (!rendered || rendered.length < 2) {
        return {
          ok: false,
          error: "После рендера нет PNG-кадров. Убедитесь, что композиция открыта и слой виден в Work Area."
        };
      }

      return {
        ok: true,
        frameCount: rendered.length,
        sourceFps: fps,
        startTime: startTime,
        endTime: endTime
      };
    } catch (e) {
      return { ok: false, error: e.toString() };
    } finally {
      if (rqItem) {
        try {
          rqItem.remove();
        } catch (ignore) {}
      }
      restoreLayerEnabledStates(savedLayers);
      comp.workAreaStart = savedWAStart;
      comp.workAreaDuration = savedWADuration;
      comp.time = savedTime;
    }
  }

  function rifeExportSelected() {
    var cfg = getRifeModeConfig();
    var comp = app.project.activeItem;
    var workDir = getNeuralProjectDir(cfg.diskFolder);

    if (!workDir) {
      return toJSON({ ok: false, error: cfg.saveError });
    }

    if (!(comp instanceof CompItem)) {
      return toJSON({ ok: false, error: "Откройте композицию" });
    }

    if (!comp.selectedLayers || comp.selectedLayers.length === 0) {
      return toJSON({ ok: false, error: "Выберите слой для интерполяции" });
    }

    var layer = comp.selectedLayers[0];
    var stamp = new Date().getTime();
    var jobDir = workDir + "/job_" + stamp;
    var inputDir = jobDir + "/input";
    var outputDir = jobDir + "/output";
    var range = getRifeTimeRange(comp, layer);

    if (!range.ok) {
      return toJSON({ ok: false, error: range.error });
    }

    try {
      var exportResult = exportLayerSequence(
        comp,
        layer,
        range.startTime,
        range.endTime,
        inputDir
      );

      if (!exportResult.ok) {
        return toJSON({ ok: false, error: exportResult.error });
      }

      var baseName = sanitizeFileName(layer.name);
      baseName = stripOutputSuffix(baseName, "_rife_v425");
      baseName = stripOutputSuffix(baseName, "_rife_v49");
      baseName = stripOutputSuffix(baseName, "_rife_v46");

      return toJSON({
        ok: true,
        inputDir: inputDir,
        outputDir: outputDir,
        workDir: jobDir,
        compName: comp.name,
        layerName: layer.name,
        baseName: baseName,
        frameCount: exportResult.frameCount,
        sourceFps: exportResult.sourceFps,
        alignStart: range.startTime
      });
    } catch (e) {
      return toJSON({ ok: false, error: e.toString() });
    }
  }

  function rifeImportResult(firstFramePath, compName, rifeCompName, outputFps, alignStart) {
    var cfg = getRifeModeConfig();
    var file = new File(firstFramePath);

    if (!file.exists) {
      return toJSON({ ok: false, error: "Результат не найден: " + file.fsName });
    }

    try {
      var origComp = findCompByName(compName);
      if (!origComp && app.project.activeItem instanceof CompItem) {
        origComp = app.project.activeItem;
      }

      if (!origComp) {
        return toJSON({ ok: false, error: "Композиция не найдена: " + compName });
      }

      var importOptions = new ImportOptions(file);
      importOptions.importAs = ImportAsType.FOOTAGE;
      importOptions.sequence = true;
      importOptions.forceAlphabetical = false;

      var footage = app.project.importFile(importOptions);
      var projectFolder = getOrCreateNeuralProjectFolder(cfg.aeFolder);
      footage.parentFolder = projectFolder;

      outputFps = parseFloat(outputFps);
      if (isNaN(outputFps) || outputFps <= 0) {
        outputFps = origComp.frameRate > 0 ? origComp.frameRate * 2 : 50;
      }

      alignStart = parseFloat(alignStart);
      if (isNaN(alignStart)) {
        alignStart = 0;
      }

      if (footage.mainSource && footage.mainSource.conformFrameRate !== undefined) {
        footage.mainSource.conformFrameRate = outputFps;
      }

      var width = footage.width;
      var height = footage.height;
      if (!width || !height) {
        width = origComp.width;
        height = origComp.height;
      }

      var pixelAspect = 1.0;
      if (footage.pixelAspect !== undefined && footage.pixelAspect > 0) {
        pixelAspect = footage.pixelAspect;
      } else if (origComp.pixelAspect !== undefined && origComp.pixelAspect > 0) {
        pixelAspect = origComp.pixelAspect;
      }

      var duration = footage.duration;
      if (!(duration > 0)) {
        duration = origComp.duration > 0 ? origComp.duration : 1;
      }

      var rifeComp = app.project.items.addComp(
        rifeCompName,
        width,
        height,
        pixelAspect,
        duration,
        outputFps
      );
      rifeComp.parentFolder = projectFolder;
      rifeComp.layers.add(footage);

      var newLayer = origComp.layers.add(rifeComp);
      newLayer.startTime = alignStart;
      newLayer.moveToBeginning();
      newLayer.selected = true;

      return toJSON({
        ok: true,
        layerName: newLayer.name,
        compName: rifeComp.name,
        footageName: footage.name,
        projectFolder: projectFolder.name,
        outputFps: outputFps
      });
    } catch (e) {
      return toJSON({ ok: false, error: e.toString() });
    }
  }

  function getUniqueNeuralOutputPath(workDir, baseName, tag) {
    var firstPath = workDir + "/" + baseName + tag + ".png";
    var firstFile = new File(firstPath);

    if (!firstFile.exists) {
      return firstFile.fsName;
    }

    var n = 2;
    while (n < 10000) {
      var numberedFile = new File(workDir + "/" + baseName + tag + "_" + n + ".png");
      if (!numberedFile.exists) {
        return numberedFile.fsName;
      }
      n++;
    }

    return firstFile.fsName;
  }

  function getNeuralModeConfig(mode) {
    if (mode === "rmbg") {
      return {
        diskFolder: "rmbg",
        aeFolder: "RMBG",
        tag: "_rmbg",
        saveError: "Сохраните проект (.aep) — файлы RMBG сохраняются в папку rmbg рядом с проектом"
      };
    }

    if (mode === "realesrgan") {
      return {
        diskFolder: "realesrgan",
        aeFolder: "RealESRGAN",
        tag: "_esrgan",
        saveError: "Сохраните проект (.aep) — файлы Real-ESRGAN сохраняются в папку realesrgan рядом с проектом"
      };
    }

    if (mode === "span") {
      return {
        diskFolder: "span",
        aeFolder: "SPAN",
        tag: "_span",
        saveError: "Сохраните проект (.aep) — файлы SPAN сохраняются в папку span рядом с проектом"
      };
    }

    if (mode === "lama") {
      return {
        diskFolder: "lama",
        aeFolder: "LaMa",
        tag: "_lama",
        saveError: "Сохраните проект (.aep) — файлы LaMa сохраняются в папку lama рядом с проектом"
      };
    }

    return {
      diskFolder: "biref",
      aeFolder: "Biref",
      tag: "_biref",
      saveError: "Сохраните проект (.aep) — файлы BiRefNet сохраняются в папку biref рядом с проектом"
    };
  }

  function neuralExportSelected(mode) {
    var cfg = getNeuralModeConfig(mode);
    var comp = app.project.activeItem;
    var workDir = getNeuralProjectDir(cfg.diskFolder);

    if (!workDir) {
      return toJSON({ ok: false, error: cfg.saveError });
    }

    if (!(comp instanceof CompItem)) {
      return toJSON({ ok: false, error: "Откройте композицию" });
    }

    if (!comp.selectedLayers || comp.selectedLayers.length === 0) {
      return toJSON({ ok: false, error: "Выберите слой с изображением" });
    }

    var layer = comp.selectedLayers[0];
    var stamp = new Date().getTime();
    var usedSource = false;
    var inputPath = workDir + "/input_" + stamp + ".png";

    try {
      if (layer.source instanceof FootageItem) {
        var mainSource = layer.source.mainSource;

        if (mainSource instanceof FileSource && mainSource.file && mainSource.file.exists) {
          if (isStillImagePath(mainSource.file.fsName)) {
            inputPath = mainSource.file.fsName;
            usedSource = true;
          }
        }
      }

      var baseName = getNeuralOriginalBaseName(layer, inputPath, usedSource, cfg.tag);
      var outputPath = getUniqueNeuralOutputPath(workDir, baseName, cfg.tag);

      if (!usedSource) {
        var outFile = new File(inputPath);
        exportLayerSoloFrame(comp, layer, outFile);

        if (!outFile.exists) {
          return toJSON({ ok: false, error: "Не удалось экспортировать кадр слоя" });
        }
      }

      return toJSON({
        ok: true,
        inputPath: inputPath,
        outputPath: outputPath,
        outputName: new File(outputPath).name,
        workDir: workDir,
        compName: comp.name,
        layerName: layer.name,
        usedSource: usedSource
      });
    } catch (e) {
      return toJSON({ ok: false, error: e.toString() });
    }
  }

  function neuralImportResult(outputPath, compName, mode) {
    var cfg = getNeuralModeConfig(mode);
    var file = new File(outputPath);

    if (!file.exists) {
      return toJSON({ ok: false, error: "Результат не найден: " + file.fsName });
    }

    try {
      var comp = findCompByName(compName);
      if (!comp && app.project.activeItem instanceof CompItem) {
        comp = app.project.activeItem;
      }

      if (!comp) {
        return toJSON({ ok: false, error: "Композиция не найдена: " + compName });
      }

      var importOptions = new ImportOptions(file);
      importOptions.importAs = ImportAsType.FOOTAGE;
      var footage = app.project.importFile(importOptions);
      var projectFolder = getOrCreateNeuralProjectFolder(cfg.aeFolder);
      footage.parentFolder = projectFolder;

      var newLayer = comp.layers.add(footage);
      newLayer.moveToBeginning();
      newLayer.selected = true;

      return toJSON({
        ok: true,
        layerName: newLayer.name,
        footageName: footage.name,
        projectFolder: projectFolder.name
      });
    } catch (e) {
      return toJSON({ ok: false, error: e.toString() });
    }
  }

  function birefExportSelected(extensionRoot) {
    return neuralExportSelected("biref");
  }

  function birefImportResult(outputPath, compName) {
    return neuralImportResult(outputPath, compName, "biref");
  }

  function rmbgExportSelected(extensionRoot) {
    return neuralExportSelected("rmbg");
  }

  function rmbgImportResult(outputPath, compName) {
    return neuralImportResult(outputPath, compName, "rmbg");
  }

  function realesrganExportSelected(extensionRoot) {
    return neuralExportSelected("realesrgan");
  }

  function realesrganImportResult(outputPath, compName) {
    return neuralImportResult(outputPath, compName, "realesrgan");
  }

  function spanExportSelected(extensionRoot) {
    return neuralExportSelected("span");
  }

  function spanImportResult(outputPath, compName) {
    return neuralImportResult(outputPath, compName, "span");
  }

  function lamaExportSelected() {
    var cfg = getNeuralModeConfig("lama");
    var comp = app.project.activeItem;
    var workDir = getNeuralProjectDir(cfg.diskFolder);

    if (!workDir) {
      return toJSON({ ok: false, error: cfg.saveError });
    }

    if (!(comp instanceof CompItem)) {
      return toJSON({ ok: false, error: "Откройте композицию" });
    }

    if (!comp.selectedLayers || comp.selectedLayers.length !== 1) {
      return toJSON({
        ok: false,
        error: "Выберите один слой с изображением и маской на этом слое."
      });
    }

    var contentLayer = comp.selectedLayers[0];

    if (!layerHasMasks(contentLayer)) {
      return toJSON({
        ok: false,
        error: "На слое нет маски. Инструмент Q — нарисуйте маску на области, которую нужно заполнить."
      });
    }

    var stamp = new Date().getTime();
    var inputPath = workDir + "/input_" + stamp + ".png";
    var maskPath = workDir + "/mask_" + stamp + ".json";

    try {
      var inputFile = new File(inputPath);
      var maskFile = new File(maskPath);
      var maskOk = exportLamaMaskJson(comp, contentLayer, maskFile);
      var imageOk = exportContentForInpaint(comp, contentLayer, inputFile);

      if (!maskOk) {
        return toJSON({ ok: false, error: "Не удалось прочитать контур маски слоя" });
      }

      if (!imageOk) {
        return toJSON({ ok: false, error: "Не удалось экспортировать слой изображения" });
      }

      var baseName = getNeuralOriginalBaseName(contentLayer, inputPath, false, cfg.tag);
      var outputPath = getUniqueNeuralOutputPath(workDir, baseName, cfg.tag);

      return toJSON({
        ok: true,
        inputPath: inputPath,
        maskPath: maskPath,
        outputPath: outputPath,
        outputName: new File(outputPath).name,
        workDir: workDir,
        compName: comp.name,
        layerName: contentLayer.name,
        maskMode: "vector"
      });
    } catch (e) {
      return toJSON({ ok: false, error: e.toString() });
    }
  }

  function lamaImportResult(outputPath, compName) {
    return neuralImportResult(outputPath, compName, "lama");
  }

  function rifeExportSelectedWrapper(extensionRoot) {
    return rifeExportSelected();
  }

  function rifeImportResultWrapper(firstFramePath, compName, rifeCompName, outputFps, alignStart) {
    return rifeImportResult(firstFramePath, compName, rifeCompName, outputFps, alignStart);
  }

  $.global.anikListT2Scripts = listScriptsInFolder;
  $.global.anikRunExternalScript = runExternalScript;
  $.global.anikListAssetFiles = listAssetFiles;
  $.global.anikListFontFamilies = listFontFamilies;
  $.global.anikApplyAssetFont = applyAssetFont;
  $.global.anikImportAssetFile = importAssetFile;
  $.global.anikLoadMnpScript = loadMnpScript;
  $.global.anikMnpAction = mnpAction;
  $.global.anikBirefExportSelected = birefExportSelected;
  $.global.anikBirefImportResult = birefImportResult;
  $.global.anikRmbgExportSelected = rmbgExportSelected;
  $.global.anikRmbgImportResult = rmbgImportResult;
  $.global.anikRealesrganExportSelected = realesrganExportSelected;
  $.global.anikRealesrganImportResult = realesrganImportResult;
  $.global.anikSpanExportSelected = spanExportSelected;
  $.global.anikSpanImportResult = spanImportResult;
  $.global.anikLamaExportSelected = lamaExportSelected;
  $.global.anikLamaImportResult = lamaImportResult;
  $.global.anikRifeExportSelected = rifeExportSelectedWrapper;
  $.global.anikRifeImportResult = rifeImportResultWrapper;
})();
