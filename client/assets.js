var Assets = {
  backScreen: "assets",
  currentFolder: "",

  brands: {
    vtb: {
      label: "ВТБ",
      backScreen: "assets",
      categories: []
    },
    ozon: {
      label: "OZON",
      backScreen: "assets",
      categories: [
        { id: "vector", label: ".ai файлы", folder: "assets/ozon/vector" },
        { id: "fonts", label: "шрифты", folder: "assets/ozon/fonts" },
        { id: "examples", label: "примеры", folder: "assets/ozon/example" },
        { id: "guides", label: "гайды", folder: "assets/ozon/guides" }
      ]
    },
    tele2: {
      label: "Tele2",
      backScreen: "assets",
      categories: []
    }
  },

  // Превью для конкретных файлов (ключ — имя файла в нижнем регистре)
  previews: {
    "logo_ozon_main.ai": "../media/preview_assets/Ozon/logo.png",
    "pattern_hypno_rgb.ai": "../media/preview_assets/Ozon/hypno.png",
    "pattern_zebra_rgb.ai": "../media/preview_assets/Ozon/zebra.png",
    "ozon_icon_circle.ai": "../media/preview_assets/Ozon/icon_circle.png",
    "ozon_icon_square.ai": "../media/preview_assets/Ozon/icon_square.png"
  },

  getPreviewSrc: function (fileName) {
    var key = fileName.toLowerCase();
    return this.previews[key] || null;
  },

  isVideoPreview: function (src) {
    return /\.(mp4|webm|mov)$/i.test(src);
  },

  buildPreviewHtml: function (file) {
    var previewSrc = this.getPreviewSrc(file.name);

    if (previewSrc) {
      if (this.isVideoPreview(previewSrc)) {
        return (
          '<div class="asset-file__preview asset-file__preview--media">' +
          '<video src="' +
          previewSrc +
          '" muted loop playsinline autoplay preload="metadata"></video>' +
          "</div>"
        );
      }

      return (
        '<div class="asset-file__preview asset-file__preview--media">' +
        '<img src="' +
        previewSrc +
        '" alt="">' +
        "</div>"
      );
    }

    var ext = file.name.split(".").pop().toLowerCase();
    var iconLabel = ext === "ai" ? "AI" : ext.toUpperCase();
    var iconClass = ext === "ai" ? "asset-file__icon--ai" : "";

    return (
      '<div class="asset-file__preview ' + iconClass + '">' + iconLabel + "</div>"
    );
  },

  getFontFaceName: function (familyId, styleId) {
    return "AnikFont-" + familyId + "-" + styleId;
  },

  ensureFontFaceStyle: function () {
    var styleEl = document.getElementById("assetsFontFaces");

    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = "assetsFontFaces";
      document.head.appendChild(styleEl);
    }

    return styleEl;
  },

  buildFontFaceCss: function (families) {
    var extPath = App.getExtensionPath();
    var css = "";
    var self = this;

    families.forEach(function (family) {
      family.styles.forEach(function (style) {
        var faceName = self.getFontFaceName(family.id, style.id);
        var fontUrl = App.toFileUrl(extPath + "/" + style.path.replace(/\//g, "/"));
        css +=
          '@font-face{font-family:"' +
          faceName +
          '";src:url("' +
          fontUrl +
          '");font-display:swap;}';
      });
    });

    return css;
  },

  init: function () {
    var self = this;

    document.querySelectorAll("#screen-assets [data-asset-brand]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        self.openBrand(btn.getAttribute("data-asset-brand"));
      });
    });

    document.getElementById("assetsFilesBack").setAttribute("data-screen", "assets-ozon");
  },

  openBrand: function (brandId) {
    var brand = this.brands[brandId];
    if (!brand) {
      return;
    }

    if (!brand.categories.length) {
      alert("Раздел «" + brand.label + "» пока пуст");
      return;
    }

    this.renderCategories(brandId);
    App.showScreen("assets-" + brandId);
  },

  renderCategories: function (brandId) {
    var brand = this.brands[brandId];
    var menu = document.getElementById("assetsCategoriesMenu");
    var title = document.getElementById("assetsBrandTitle");
    var backBtn = document.querySelector("#screen-assets-ozon .back-btn");

    title.textContent = brand.label;
    backBtn.setAttribute("data-screen", brand.backScreen);
    menu.innerHTML = "";

    brand.categories.forEach(function (cat) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "menu-item menu-item--sub";
      btn.innerHTML = '<span>' + cat.label + "</span>";
      btn.addEventListener("click", function () {
        Assets.openCategory(brandId, cat);
      });
      menu.appendChild(btn);
    });
  },

  openCategory: function (brandId, category) {
    var brand = this.brands[brandId];
    this.backScreen = "assets-" + brandId;

    this.currentFolder = category.folder;
    document.getElementById("assetsFilesTitle").textContent = brand.label + " — " + category.label;
    document.getElementById("assetsFilesBack").setAttribute("data-screen", this.backScreen);

    var list = document.getElementById("assetsFilesList");
    list.className = category.id === "fonts" ? "assets-files-list assets-fonts-list" : "assets-files-list";
    list.innerHTML = '<p class="menu-status">Загрузка…</p>';

    App.showScreen("assets-files");

    if (category.id === "fonts") {
      App.ensureHostReady(function () {
        var extPath = App.escapeForEval(App.getExtensionPath());

        App.csInterface.evalScript(
          'anikListFontFamilies("' + extPath + '", "' + App.escapeForEval(category.folder) + '")',
          function (result) {
            Assets.renderFonts(result, list);
          }
        );
      });
      return;
    }

    App.ensureHostReady(function () {
      var extPath = App.escapeForEval(App.getExtensionPath());

      App.csInterface.evalScript(
        'anikListAssetFiles("' + extPath + '", "' + App.escapeForEval(category.folder) + '")',
        function (result) {
          Assets.renderFiles(result, list);
        }
      );
    });
  },

  renderFiles: function (result, list) {
    if (!result || result.indexOf("EvalScript error") !== -1) {
      list.innerHTML = '<p class="menu-status menu-status--error">CEP не подключён к After Effects</p>';
      return;
    }

    var response;

    try {
      response = JSON.parse(result);
    } catch (e) {
      list.innerHTML = '<p class="menu-status menu-status--error">Ошибка: ' + result + "</p>";
      return;
    }

    if (!response.files || !response.files.length) {
      var hint = response.hint || response.searchedPath || response.folder || "";
      list.innerHTML =
        '<p class="menu-status">Файлы не найдены</p>' +
        (hint ? '<p class="menu-status" style="font-size:10px">' + hint + "</p>" : "");
      return;
    }

    list.innerHTML = "";

    response.files.forEach(function (file) {
      var card = document.createElement("div");
      card.className = "asset-file";

      card.innerHTML =
        Assets.buildPreviewHtml(file) +
        '<p class="asset-file__name">' +
        file.name +
        "</p>" +
        '<button type="button" class="mnp-btn asset-file__import">Импорт</button>';

      card.querySelector(".asset-file__import").addEventListener("click", function () {
        Assets.importFile(file.path, this);
      });

      list.appendChild(card);
    });
  },

  renderFonts: function (result, list) {
    if (!result || result.indexOf("EvalScript error") !== -1) {
      list.innerHTML = '<p class="menu-status menu-status--error">CEP не подключён к After Effects</p>';
      return;
    }

    var response;

    try {
      response = JSON.parse(result);
    } catch (e) {
      list.innerHTML = '<p class="menu-status menu-status--error">Ошибка: ' + result + "</p>";
      return;
    }

    if (!response.families || !response.families.length) {
      var hint = response.hint || response.searchedPath || response.folder || "";
      list.innerHTML =
        '<p class="menu-status">Шрифты не найдены</p>' +
        (hint ? '<p class="menu-status" style="font-size:10px">' + hint + "</p>" : "");
      return;
    }

    this.ensureFontFaceStyle().textContent = this.buildFontFaceCss(response.families);

    list.innerHTML = "";

    response.families.forEach(function (family) {
      var card = document.createElement("div");
      card.className = "font-family-card";

      var defaultStyle = family.styles[0];
      var previewFace = Assets.getFontFaceName(family.id, defaultStyle.id);

      var selectHtml = family.styles
        .map(function (style) {
          return (
            '<option value="' +
            style.path +
            '" data-style-id="' +
            style.id +
            '">' +
            style.label +
            "</option>"
          );
        })
        .join("");

      card.innerHTML =
        '<p class="font-family-card__name">' +
        family.name +
        "</p>" +
        '<div class="font-family-card__preview" style="font-family:\'' +
        previewFace +
        "', sans-serif\">Aa Бб 123</div>" +
        '<label class="font-family-card__label">Начертание</label>' +
        '<select class="font-family-card__select">' +
        selectHtml +
        "</select>" +
        '<button type="button" class="mnp-btn font-family-card__apply">Установить и применить</button>';

      var preview = card.querySelector(".font-family-card__preview");
      var select = card.querySelector(".font-family-card__select");
      var applyBtn = card.querySelector(".font-family-card__apply");

      select.addEventListener("change", function () {
        var option = select.options[select.selectedIndex];
        var styleId = option.getAttribute("data-style-id");
        preview.style.fontFamily = "'" + Assets.getFontFaceName(family.id, styleId) + "', sans-serif";
      });

      applyBtn.addEventListener("click", function () {
        Assets.applyFont(select.value, applyBtn);
      });

      list.appendChild(card);
    });
  },

  applyFont: function (relativePath, btn) {
    btn.disabled = true;
    btn.textContent = "Установка…";

    App.ensureHostReady(function () {
      var extPath = App.escapeForEval(App.getExtensionPath());

      App.csInterface.evalScript(
        'anikApplyAssetFont("' + extPath + '", "' + App.escapeForEval(relativePath) + '")',
        function (result) {
          btn.disabled = false;
          btn.textContent = "Установить и применить";

          try {
            var response = JSON.parse(result);
            if (!response.ok) {
              alert(response.error || "Не удалось применить шрифт");
            }
          } catch (e) {
            alert("Ошибка: " + result);
          }
        }
      );
    });
  },

  importFile: function (relativePath, btn) {
    btn.disabled = true;
    btn.textContent = "Импорт…";

    App.ensureHostReady(function () {
      var extPath = App.escapeForEval(App.getExtensionPath());

      App.csInterface.evalScript(
        'anikImportAssetFile("' + extPath + '", "' + App.escapeForEval(relativePath) + '")',
        function (result) {
          btn.disabled = false;
          btn.textContent = "Импорт";

          try {
            var response = JSON.parse(result);
            if (!response.ok) {
              alert(response.error || "Ошибка импорта");
            }
          } catch (e) {
            alert("Ошибка: " + result);
          }
        }
      );
    });
  }
};

Assets.init();
