/**
 * pbdb-api-layer.js —— 按需请求 PostGIS API 的动态图层适配器（无构建依赖）
 *
 * 由 geo-config.js 的 apiType 字段驱动，本文件不含站点地址、图层名或密钥。
 * 低缩放级别渲染网格聚合点（带数字），高缩放级别渲染真实点位与属性弹窗。
 * 聚合图标与点位图标统一复用 L.GeoMarker 工厂，与静态 GeoJSON 图层同款样式：
 * 图层设置里的配色模式 / 单色 / 图标 / 图标大小 / 标签 / 透明度 / 聚类开关均生效。
 */
(function (global) {
  "use strict";

  var DEFAULTS = {
    api: "",
    debounceMs: 250,
    clusterBelowZoom: 6,
    limitCluster: 1500,
    limitPoints: 4000,
    maxZoomLimit: 5000,
    timeoutMs: 8000,
    cooldownMs: 60000,
    colorCluster: "",
    colorPoint: "",
    color: "",
    opacity: 1,
    icon: "",
    iconSize: 20,
    labelEnabled: false,
    labelField: "Name",
    clustering: true,
    label: "动态 API 图层",
    source: "",
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      }[c];
    });
  }

  function fmt(v) {
    return v === null || v === undefined || v === ""
      ? ""
      : String(v);
  }

  function PBDBApiLayer(map, cfg) {
    this.map = map;
    this.cfg = Object.assign({}, DEFAULTS, cfg || {});
    this.layer = L.layerGroup();
    this.renderer = L.canvas({ padding: 0.5 });
    this.layer._pbdbApiLayer = this;
    this.enabled = false;
    this.abort = null;
    this.timer = null;
    this.lastKey = "";
    this.lastGj = null;
    this.clustered = null;
    this.opacity = this.cfg.opacity;
    this.style = {
      colorMode: this.cfg.colorMode || "single",
      color: this.cfg.color || this.cfg.colorPoint,
      field: this.cfg.colorField || "",
    };
    this._cooldownUntil = 0;
    this._warnedCooldown = false;
    var self = this;
    this._onMove = function () {
      self.schedule();
    };
  }

  PBDBApiLayer.prototype.enable = function () {
    if (this.enabled) return;
    this.enabled = true;
    this.layer.addTo(this.map);
    this.map.on("moveend zoomend", this._onMove);
    this.schedule(0);
  };

  PBDBApiLayer.prototype.disable = function () {
    if (!this.enabled) return;
    this.enabled = false;
    this.map.off("moveend zoomend", this._onMove);
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.abort) {
      this.abort.abort();
      this.abort = null;
    }
    this.map.removeLayer(this.layer);
    this.layer.clearLayers();
    this.lastKey = "";
    this.lastGj = null;
    this.clustered = null;
  };

  PBDBApiLayer.prototype.schedule = function (delay) {
    if (!this.enabled) return;
    var self = this;
    if (this.timer) clearTimeout(this.timer);
    var d = delay === undefined ? this.cfg.debounceMs : delay;
    var wait = this._cooldownUntil - Date.now();
    if (wait > 0) d = Math.max(d, wait + 50);
    this.timer = setTimeout(function () {
      self.timer = null;
      self.load();
    }, Math.max(0, d));
  };

  PBDBApiLayer.prototype.load = function () {
    if (!this.enabled) return;
    if (Date.now() < this._cooldownUntil) return;
    if (!this.cfg.api) return;

    var b = this.map.getBounds();
    var z = Math.round(this.map.getZoom());
    var bbox = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]
      .map(function (v) {
        return Number(v).toFixed(4);
      })
      .join(",");
    // 服务端按 zoom 决定聚合/点位；关闭聚类时显式请求 cluster=0
    var clustered =
      this.cfg.clustering !== false && z < this.cfg.clusterBelowZoom;
    var key = bbox + "|" + z + "|" + clustered;
    if (key === this.lastKey) return;
    this.lastKey = key;

    var limit = clustered
      ? this.cfg.limitCluster
      : Math.min(this.cfg.limitPoints, this.cfg.maxZoomLimit);
    var url =
      this.cfg.api +
      "?bbox=" +
      encodeURIComponent(bbox) +
      "&zoom=" +
      z +
      (this.cfg.clustering === false ? "&cluster=0" : "") +
      "&limit=" +
      limit;

    if (this.abort) this.abort.abort();
    var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    this.abort = ctrl;
    var self = this;
    var timedOut = false;
    var to = setTimeout(function () {
      timedOut = true;
      if (ctrl) ctrl.abort();
    }, this.cfg.timeoutMs);

    fetch(url, { signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        if (r.status === 429) {
          var e = new Error("RATE_LIMIT");
          e.code = 429;
          throw e;
        }
        if (!r.ok) {
          var e2 = new Error("HTTP " + r.status);
          e2.code = r.status;
          throw e2;
        }
        return r.json();
      })
      .then(function (gj) {
        clearTimeout(to);
        if (self.abort !== ctrl || !self.enabled) return;
        try {
          self.render(gj, false);
        } catch (e) {
          self.lastKey = "";
          console.warn("[DynamicApiLayer] render failed:", e);
        }
      })
      .catch(function (err) {
        clearTimeout(to);
        if (self.abort !== ctrl || !self.enabled) return;
        if (err && err.name === "AbortError" && !timedOut) return;
        self.lastKey = ""; // 失败后清空，允许下次移动重试
        if (err && err.code === 429) {
          self._cooldownUntil = Date.now() + self.cfg.cooldownMs;
          err.message = "请求过于频繁，请 " + Math.round(self.cfg.cooldownMs / 1000) + " 秒后再试";
        } else if (timedOut) {
          err = new Error("请求超时，请稍后移动地图重试");
        }
        if (self.cfg.onError) self.cfg.onError(err);
        if (global.console) console.warn("[PBDBApiLayer] load failed:", err && err.message);
      });
  };

  PBDBApiLayer.prototype.popupHtml = function (p) {
    var rows = [
      ["地层", fmt(p.formation)],
      [
        "年代",
        [fmt(p.early_interval), fmt(p.late_interval)].filter(Boolean).join(" / ") +
          (p.max_ma != null || p.min_ma != null
            ? " (" + fmt(p.max_ma) + "–" + fmt(p.min_ma) + " Ma)"
            : ""),
      ],
      ["产出记录", fmt(p.n_occs)],
      [
        "国家/地区",
        [fmt(p.country_codes), fmt(p.state), fmt(p.county)].filter(Boolean).join(" · "),
      ],
      ["岩性", fmt(p.lithology_1)],
      ["沉积环境", fmt(p.environment)],
      ["文献", [fmt(p.ref_pubyr), fmt(p.reference_no)].filter(Boolean).join(" · ")],
      ["PBDB ID", fmt(p.id)],
    ];
    var html =
      '<div class="pbdb-popup"><b>' +
      esc(p.collection_name || "PBDB 采集点") +
      "</b><table>";
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i][1]) continue;
      html +=
        "<tr><th>" +
        esc(rows[i][0]) +
        "</th><td>" +
        esc(rows[i][1]) +
        "</td></tr>";
    }
    html += "</table>";
    var src = this.cfg.sourceShort || this.cfg.source;
    if (src) {
      html +=
        '<div class="pbdb-popup-src">数据源：' + esc(src) + "</div>";
    }
    html += "</div>";
    return html;
  };

  /** 与静态点图层 getFeatureFillColor 同源的顺序 / 字段配色 */
  function pointColor(adapter, p, idx) {
    var st = adapter.style;
    var fallback = adapter.cfg.color || adapter.cfg.colorPoint;
    var gu = global.GeoUtils;
    if (st.colorMode === "field" && st.field && gu && gu.getFeatureColorByField) {
      return gu.getFeatureColorByField(p, st.field, idx) || fallback;
    }
    if (st.colorMode === "sequential" && gu && gu.getFeatureColorByIndex) {
      return gu.getFeatureColorByIndex(idx);
    }
    return st.color || fallback;
  }

  /** 聚合图标：复用静态图层同一套 L.GeoMarker 工厂，中心显示 count */
  PBDBApiLayer.prototype._clusterIcon = function (color, count, op) {
    var G = global.L && global.L.GeoMarker;
    if (!G) return null;
    var icon =
      G.isExternalPath && G.isExternalPath(this.cfg.icon)
        ? G.createCustomClusterIcon(this.cfg.icon, color, count)
        : G.getClusterIconForType(this.cfg.icon, color, count);
    if (op < 1 && icon && icon.options && icon.options.html) {
      icon.options.html =
        '<div class="gm-op-wrap" style="opacity:' + op + '">' +
        icon.options.html +
        "</div>";
    }
    return icon;
  };

  PBDBApiLayer.prototype.render = function (gj, silent) {
    this.lastGj = gj;
    this.clustered = !!(gj && gj.meta && gj.meta.clustered);
    this.layer.clearLayers();
    var feats = (gj && gj.features) || [];
    var r = this.renderer;
    var op = this.opacity;
    var clusterColor =
      this.cfg.colorCluster || this.style.color || this.cfg.colorPoint;
    var G = global.L && global.L.GeoMarker;
    var self = this;

    for (var i = 0; i < feats.length; i++) {
      var f = feats[i];
      var p = f.properties || {};
      var co = f.geometry && f.geometry.coordinates;
      if (!co || co.length < 2) continue;
      var m;
      if (this.clustered) {
        var count = p.count != null ? p.count : 1;
        var icon = this._clusterIcon(clusterColor, count, op);
        if (icon) {
          m = L.marker([co[1], co[0]], { icon: icon });
        } else {
          var rad = Math.max(8, Math.min(28, 6 + Math.log10(count + 1) * 7));
          m = L.circleMarker([co[1], co[0]], {
            renderer: r,
            radius: rad,
            color: clusterColor,
            weight: 2,
            fillColor: clusterColor,
            fillOpacity: op,
            opacity: op,
          });
        }
        m.bindPopup(
          "<b>" +
            esc(this.cfg.label || "动态图层") +
            " 聚合</b><br>采集点：" +
            esc(count) +
            " 个<br>化石产出记录：" +
            esc(p.n_occs) +
            " 条<br>" +
            '<span class="pbdb-popup-hint">放大到 ' +
            this.cfg.clusterBelowZoom +
            " 级以上查看单个点位</span>",
        );
      } else {
        var col = pointColor(this, p, i);
        var label =
          this.cfg.labelEnabled && this.cfg.labelField
            ? p[this.cfg.labelField] || p.collection_name || ""
            : "";
        if (G) {
          m = G.createPointMarkerByType(
            this.map,
            f,
            L.latLng(co[1], co[0]),
            col,
            label,
            this.cfg.icon,
            this.cfg.iconSize,
            op,
          );
        } else {
          m = L.circleMarker([co[1], co[0]], {
            renderer: r,
            radius: 8,
            color: "#fff",
            weight: 2,
            fillColor: col,
            fillOpacity: op,
            opacity: op,
          });
        }
        m.bindPopup(this.popupHtml(p));
      }
      // 挂标准 GeoJSON feature 引用：全局 popup「📋 详情」按钮从
      // popup._source.feature 读取属性，并借 _featureCache 反查 layerId。
      m.feature = f;
      m._pbdbProps = p;
      m._pbdbLayerId = this.cfg.checkboxId;
      this.layer.addLayer(m);
    }

    var meta = gj && gj.meta;
    if (!silent && meta && meta.truncated) {
      if (this.cfg.onTruncated) this.cfg.onTruncated(meta, this.clustered);
    }
    if (!silent && this.cfg.onData) this.cfg.onData(feats, meta, this.clustered);
  };

  /** 设置图层不透明度 */
  PBDBApiLayer.prototype.setOpacity = function (op) {
    this.opacity = op == null ? 1 : Number(op);
    if (this.lastGj) this.render(this.lastGj, true);
  };

  /** 设置样式；与静态图层同款字段，聚合/点位切换时重新请求 */
  PBDBApiLayer.prototype.setStyle = function (opts) {
    if (!opts) return;
    var self = this;
    var clusterChanged = false;
    [
      "colorMode",
      "color",
      "field",
      "opacity",
      "icon",
      "iconSize",
      "labelEnabled",
      "labelField",
      "clustering",
    ].forEach(function (k) {
      if (opts[k] === undefined) return;
      if (k === "opacity") return self.setOpacity(opts[k]);
      if (k === "clustering" && self.cfg.clustering !== opts[k])
        clusterChanged = true;
      self.cfg[k] = opts[k];
      if (k === "colorMode") self.style.colorMode = opts[k];
      else if (k === "color") self.style.color = opts[k] || self.cfg.colorPoint;
      else if (k === "field") self.style.field = opts[k];
    });
    if (clusterChanged) {
      this.lastKey = "";
      this.schedule(0);
    } else if (this.lastGj) {
      this.render(this.lastGj, true);
    }
  };

  global.PBDBApiLayer = PBDBApiLayer;
  // apiType → 适配器注册表：后续新增 PostGIS 图层只需登记适配器 + geo-config 配置
  global.OGV_API_ADAPTERS = global.OGV_API_ADAPTERS || {};
  global.OGV_API_ADAPTERS.pbdb = PBDBApiLayer;
})(window);
