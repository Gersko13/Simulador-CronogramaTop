// app.js
(() => {
  "use strict";

  // =========================
  // CONSTANTES (VBA)
  // =========================
  const TASA_IMPUESTO_2DA = 0.05;

  // URL SIEMPRE (proxy con CORS) -> evita que el logo “no salga” en PDF
  const LOGO_URL =
    "https://images.weserv.nl/?url=tasatop.com.pe/wp-content/uploads/elementor/thumbs/logos-17-r320c27cra7m7te2fafiia4mrbqd3aqj7ifttvy33g.png";

  // =========================
  // UTILIDADES FECHA (UTC para evitar DST)
  // =========================
  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  function makeUTCDate(y, m1, d) {
    return new Date(Date.UTC(y, m1 - 1, d, 0, 0, 0, 0));
  }

  function toUTCDateFromInput(value) {
    if (!value || typeof value !== "string") return null;
    const parts = value.split("-");
    if (parts.length !== 3) return null;
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    const d = Number(parts[2]);
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
    const dt = makeUTCDate(y, m, d);
    if (dt.getUTCFullYear() !== y || (dt.getUTCMonth() + 1) !== m || dt.getUTCDate() !== d) return null;
    return dt;
  }

  function dateDiffDaysUTC(d1, d2) {
    const t1 = Date.UTC(d1.getUTCFullYear(), d1.getUTCMonth(), d1.getUTCDate());
    const t2 = Date.UTC(d2.getUTCFullYear(), d2.getUTCMonth(), d2.getUTCDate());
    return Math.round((t2 - t1) / MS_PER_DAY);
  }

  function addMonthsUTC(dateUTC, months) {
    const y = dateUTC.getUTCFullYear();
    const m0 = dateUTC.getUTCMonth();
    const d = dateUTC.getUTCDate();

    const targetMonthIndex = m0 + months;
    const y2 = y + Math.floor(targetMonthIndex / 12);
    const m2 = ((targetMonthIndex % 12) + 12) % 12;

    const lastDay = new Date(Date.UTC(y2, m2 + 1, 0)).getUTCDate();
    const d2 = Math.min(d, lastDay);
    return new Date(Date.UTC(y2, m2, d2));
  }

  function formatDateDDMMYYYY(dateUTC) {
    if (!dateUTC) return "";
    const dd = String(dateUTC.getUTCDate()).padStart(2, "0");
    const mm = String(dateUTC.getUTCMonth() + 1).padStart(2, "0");
    const yyyy = dateUTC.getUTCFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  function nowStampYYYYMMDD_HHMMSS() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const HH = String(d.getHours()).padStart(2, "0");
    const MM = String(d.getMinutes()).padStart(2, "0");
    const SS = String(d.getSeconds()).padStart(2, "0");
    return `${yyyy}${mm}${dd}_${HH}${MM}${SS}`;
  }

  function formatGeneratedAt() {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    const HH = String(d.getHours()).padStart(2, "0");
    const MM = String(d.getMinutes()).padStart(2, "0");
    const SS = String(d.getSeconds()).padStart(2, "0");
    return `${dd}/${mm}/${yyyy} ${HH}:${MM}:${SS}`;
  }

  // =========================
  // ROUND VBA (banker's)
  // =========================
  function roundBankers(value, digits) {
    if (!Number.isFinite(value)) return 0;
    const factor = Math.pow(10, digits);
    const n = value * factor;

    const eps = 1e-12 * Math.max(1, Math.abs(n));
    const sign = n < 0 ? -1 : 1;
    const abs = Math.abs(n);

    const floor = Math.floor(abs + eps);
    const frac = abs - floor;

    if (Math.abs(frac - 0.5) <= 1e-10) {
      const isEven = (floor % 2) === 0;
      const rounded = isEven ? floor : floor + 1;
      return sign * (rounded / factor);
    }
    return sign * (Math.round(abs + eps) / factor);
  }

  // =========================
  // NORMALIZACIÓN (VBA)
  // =========================
  function normalizarClave(s) {
    s = String(s ?? "").trim().toUpperCase();
    const map = { "Á":"A","É":"E","Í":"I","Ó":"O","Ú":"U","Ü":"U","Ñ":"N" };
    s = s.replace(/[ÁÉÍÓÚÜÑ]/g, ch => map[ch] || ch);
    s = s.replace(/\s+/g, " ").trim();
    return s;
  }

  // =========================
  // REGLAS (VBA)
  // =========================
  function obtenerDiaPago(producto) {
    switch (normalizarClave(producto)) {
      case "IKB": return 15;
      case "ALI": return 28;
      case "PET": return 10;
      case "M&L": return 20;
      default: return 15;
    }
  }

  function frecuenciaAMeses(frecuencia, plazoMeses) {
    switch (normalizarClave(frecuencia)) {
      case "MENSUAL": return 1;
      case "BIMESTRAL": return 2;
      case "TRIMESTRAL": return 3;
      case "SEMESTRAL": return 6;
      case "ANUAL": return 12;
      case "AL FINALIZAR": return plazoMeses;
      default: return 1;
    }
  }

  function fechaPagoMes(fechaBaseUTC, mesOffset, diaPago) {
    const shifted = addMonthsUTC(fechaBaseUTC, mesOffset);
    const y = shifted.getUTCFullYear();
    const m = shifted.getUTCMonth() + 1;
    const ultimoDia = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const d = Math.min(diaPago, ultimoDia);
    return makeUTCDate(y, m, d);
  }

  function calcularPrimeraFechaPago(fechaInicioUTC, diaPago, opcionPrimerPago) {
    const op = normalizarClave(opcionPrimerPago);
    if (fechaInicioUTC.getUTCDate() > diaPago) {
      return fechaPagoMes(fechaInicioUTC, 1, diaPago);
    }
    if (op.includes("MES") && op.includes("INVERSION")) {
      return fechaPagoMes(fechaInicioUTC, 0, diaPago);
    }
    return fechaPagoMes(fechaInicioUTC, 1, diaPago);
  }

  function esMesDePago(i, freqMeses) {
    if (freqMeses <= 0) return false;
    return (i % freqMeses) === 0;
  }

  // =========================
  // FORMATO
  // =========================
  function formatNumber2(n) {
    const v = Number(n);
    if (!Number.isFinite(v)) return "0.00";
    return v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function money(moneda, n) {
    return `${moneda} ${formatNumber2(n)}`;
  }

  function formatTA(tasaEA) {
    const pct = tasaEA * 100;
    const s = pct.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
    return `${s}%`;
  }

  // =========================
  // LÓGICA PRINCIPAL (VBA)
  // =========================
  function generarCronograma(inputs) {
    const {
      fechaInicioUTC, monto, moneda, tasaEA, plazo,
      producto, frecuenciaInteres, frecuenciaCapital, opcionPrimerPago
    } = inputs;

    const diaPago = obtenerDiaPago(producto);
    const freqIntMeses = frecuenciaAMeses(frecuenciaInteres, plazo);
    const freqCapMeses = frecuenciaAMeses(frecuenciaCapital, plazo);

    let fechaPagoAnterior = calcularPrimeraFechaPago(fechaInicioUTC, diaPago, opcionPrimerPago);

    let saldo = monto;
    let pagosInteresCont = 0;
    let pagosCapitalCont = 0;

    let numPagosCapital;
    if (normalizarClave(frecuenciaCapital) === "AL FINALIZAR") {
      numPagosCapital = 1;
    } else {
      numPagosCapital = Math.floor((plazo + freqCapMeses - 1) / freqCapMeses);
      if (numPagosCapital < 1) numPagosCapital = 1;
    }
    const amortBase = monto / numPagosCapital;

    const rows = [];

    for (let i = 0; i <= plazo; i++) {
      const mes = i;

      let fechaPagoUTC = null;
      let fechaCronoUTC = null;

      let diasInfo = 0;
      let diasInteres = 0;

      let pagaInteres = false;
      let pagaCapital = false;

      let interesMes = 0;
      let interesBrutoPago = 0;
      let impuesto = 0;
      let interesDepositar = 0;

      let devolucionCapital = 0;

      if (i === 0) {
        fechaPagoUTC = null;
        fechaCronoUTC = fechaInicioUTC;
        diasInfo = 0;
      } else {
        if (i === 1) {
          fechaPagoUTC = fechaPagoAnterior;
        } else {
          fechaPagoUTC = fechaPagoMes(fechaPagoAnterior, 1, diaPago);
          fechaPagoAnterior = fechaPagoUTC;
        }

        // CLAVE: Cronograma = Pago (mes>=1)
        fechaCronoUTC = fechaPagoUTC;

        if (i === 1) {
          diasInfo = dateDiffDaysUTC(fechaInicioUTC, fechaPagoUTC);
          if (diasInfo < 0) diasInfo = 0;
        } else {
          const fechaPagoPrev = fechaPagoMes(fechaPagoUTC, -1, diaPago);
          diasInfo = dateDiffDaysUTC(fechaPagoPrev, fechaPagoUTC);
          if (diasInfo <= 0) diasInfo = 30;
        }
      }

      // INTERÉS
      if (i === 0) {
        pagaInteres = false;
      } else {
        if (freqIntMeses === 1) pagaInteres = true;
        else if (esMesDePago(mes, freqIntMeses) || mes === plazo) pagaInteres = true;
        else pagaInteres = false;
      }

      if (pagaInteres) {
        if (pagosInteresCont === 0) {
          diasInteres = dateDiffDaysUTC(fechaInicioUTC, fechaPagoUTC);
          if (diasInteres < 0) diasInteres = 0;
        } else {
          diasInteres = 30 * freqIntMeses;
        }

        interesBrutoPago = (((1 + tasaEA) ** (diasInteres / 360)) - 1) * saldo;
        interesBrutoPago = roundBankers(interesBrutoPago, 2);
        impuesto = roundBankers(interesBrutoPago * TASA_IMPUESTO_2DA, 2);
        interesDepositar = roundBankers(interesBrutoPago - impuesto, 2);
        interesMes = interesBrutoPago;

        pagosInteresCont++;
      } else {
        diasInteres = 0;
        interesMes = 0;
        interesBrutoPago = 0;
        impuesto = 0;
        interesDepositar = 0;
      }

      // CAPITAL
      if (i === 0) {
        pagaCapital = false;
      } else {
        if (normalizarClave(frecuenciaCapital) === "AL FINALIZAR") {
          pagaCapital = (mes === plazo);
        } else {
          pagaCapital = esMesDePago(mes, freqCapMeses) || (mes === plazo);
        }
      }

      const saldoInicio = saldo;

      if (pagaCapital && saldo > 0) {
        pagosCapitalCont++;

        if (mes === plazo || pagosCapitalCont === numPagosCapital) {
          devolucionCapital = saldo;
        } else {
          devolucionCapital = roundBankers(amortBase, 2);
          if (devolucionCapital > saldo) devolucionCapital = saldo;
        }

        saldo = roundBankers(saldo - devolucionCapital, 2);
        if (saldo < 0) saldo = 0;
      } else {
        devolucionCapital = 0;
      }

      const totalDepositar = roundBankers(interesDepositar + devolucionCapital, 2);

      rows.push({
        mes: i,
        fechaCronoUTC,
        fechaPagoUTC: i === 0 ? null : fechaPagoUTC,
        dias: i === 0 ? "" : (pagaInteres ? diasInteres : diasInfo),

        montoBase: roundBankers(saldoInicio, 2),
        interesBruto: interesMes,
        impuesto,
        interesDepositar,
        devolucionCapital,
        saldoCapital: saldo,
        totalDepositar
      });
    }

    const totalInteresDepositar = roundBankers(rows.reduce((a, r) => a + (Number(r.interesDepositar) || 0), 0), 2);
    const totalDevCap = roundBankers(rows.reduce((a, r) => a + (Number(r.devolucionCapital) || 0), 0), 2);
    const totalDepositar = roundBankers(rows.reduce((a, r) => a + (Number(r.totalDepositar) || 0), 0), 2);

    return {
      rows,
      totals: {
        interesDepositar: totalInteresDepositar,
        devolucionCapital: totalDevCap,
        totalDepositar
      }
    };
  }

  // =========================
  // VALIDACIONES UI
  // =========================
  function clearErrors() {
    document.querySelectorAll(".field__error").forEach(e => (e.textContent = ""));
    document.querySelectorAll("input,select").forEach(f => f.classList.remove("is-invalid"));
    $("#alerts").innerHTML = "";
  }

  function setFieldError(id, msg) {
    const el = document.getElementById(id);
    if (el) el.classList.add("is-invalid");
    const err = document.getElementById("err_" + id);
    if (err) err.textContent = msg;
  }

  function showTopError(title, text) {
    const alerts = $("#alerts");
    const div = document.createElement("div");
    div.className = "alert";
    div.innerHTML = `
      <span class="alert__dot"></span>
      <div>
        <p class="alert__title">${escapeHtml(title)}</p>
        <p class="alert__text">${escapeHtml(text)}</p>
      </div>
    `;
    alerts.appendChild(div);
  }

  function validateInputs(raw) {
    const errors = [];
    if (!raw.fechaInicioUTC) errors.push({ field: "fechaInicio", msg: "La fecha de inicio no es una fecha válida." });
    if (!Number.isFinite(raw.monto) || raw.monto <= 0) errors.push({ field: "monto", msg: "El monto debe ser numérico y mayor a 0." });
    if (!raw.moneda || (raw.moneda !== "S/" && raw.moneda !== "$")) errors.push({ field: "moneda", msg: "La moneda está vacía o no es válida. Usa S/ o $." });
    if (!Number.isFinite(raw.tasaEA_pct)) errors.push({ field: "tasaEA", msg: "La tasa debe ser numérica." });
    if (!Number.isFinite(raw.plazo) || raw.plazo <= 0 || !Number.isInteger(raw.plazo)) errors.push({ field: "plazo", msg: "El plazo en meses debe ser numérico entero y mayor a 0." });
    if (!raw.producto) errors.push({ field: "producto", msg: "El producto está vacío." });
    if (!raw.frecuenciaInteres) errors.push({ field: "freqInteres", msg: "La frecuencia de intereses está vacía." });
    if (!raw.frecuenciaCapital) errors.push({ field: "freqCapital", msg: "La devolución de capital está vacía." });
    return errors;
  }

  // =========================
  // RENDER UI
  // =========================
  function renderSummary(inputs) {
    const el = $("#summary");
    const html = `
      <div class="kv">
        <div>
          <div class="kv__label">TA</div>
          <div class="kv__value kv__value--brand">${escapeHtml(formatTA(inputs.tasaEA))}</div>
        </div>
        <div>
          <div class="kv__label">Monto invertido</div>
          <div class="kv__value">${escapeHtml(money(inputs.moneda, inputs.monto))}</div>
        </div>
        <div>
          <div class="kv__label">Producto</div>
          <div class="kv__value">${escapeHtml(inputs.producto)}</div>
        </div>
        <div>
          <div class="kv__label">Plazo</div>
          <div class="kv__value">${escapeHtml(String(inputs.plazo))} Meses</div>
        </div>
        <div>
          <div class="kv__label">Frecuencia (interés)</div>
          <div class="kv__value">${escapeHtml(inputs.frecuenciaInteres)}</div>
        </div>
        <div>
          <div class="kv__label">Tipo tasa</div>
          <div class="kv__value">Tasa Efectiva Anual</div>
        </div>
        <div style="grid-column:1 / -1;">
          <div class="kv__label">Devolución de capital</div>
          <div class="kv__value">${escapeHtml(inputs.frecuenciaCapital)}</div>
        </div>
      </div>
    `;
    el.innerHTML = html;
  }

  function renderTable(result) {
    const tbody = $("#tbody");
    const tfoot = $("#tfoot");
    tbody.innerHTML = "";
    tfoot.innerHTML = "";

    result.rows.forEach(r => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${r.mes}</td>
        <td>${escapeHtml(formatDateDDMMYYYY(r.fechaCronoUTC))}</td>
        <td>${escapeHtml(formatDateDDMMYYYY(r.fechaPagoUTC))}</td>
        <td>${escapeHtml(String(r.dias))}</td>
        <td>${escapeHtml(formatNumber2(r.montoBase))}</td>
        <td>${escapeHtml(formatNumber2(r.interesBruto))}</td>
        <td>${escapeHtml(formatNumber2(r.impuesto))}</td>
        <td>${escapeHtml(formatNumber2(r.interesDepositar))}</td>
        <td>${escapeHtml(formatNumber2(r.devolucionCapital))}</td>
        <td>${escapeHtml(formatNumber2(r.saldoCapital))}</td>
        <td>${escapeHtml(formatNumber2(r.totalDepositar))}</td>
      `;
      tbody.appendChild(tr);
    });

    const trf = document.createElement("tr");
    trf.innerHTML = `
      <td>TOTAL</td>
      <td colspan="6"></td>
      <td>${escapeHtml(formatNumber2(result.totals.interesDepositar))}</td>
      <td>${escapeHtml(formatNumber2(result.totals.devolucionCapital))}</td>
      <td></td>
      <td>${escapeHtml(formatNumber2(result.totals.totalDepositar))}</td>
    `;
    tfoot.appendChild(trf);

    $("#rowCount").textContent = `${result.rows.length} filas (incluye Mes 0)`;
  }

  // =========================
  // LOGO -> dataURL (para PDF)
  // =========================
  let cachedLogoDataUrl = null;

  async function getLogoDataUrl() {
    if (cachedLogoDataUrl) return cachedLogoDataUrl;

    const res = await fetch(LOGO_URL, { mode: "cors", cache: "force-cache" });
    if (!res.ok) throw new Error(`Logo HTTP ${res.status}`);

    const blob = await res.blob();
    const dataUrl = await blobToDataURL(blob);

    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  }

  function blobToDataURL(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  // =========================
  // PDF (estética + MEMBRETE + bloque azul con PLAZO EN DÍAS)
  // =========================
  async function exportPDF(state) {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });

    const pageW = doc.internal.pageSize.getWidth();
    const margin = 28;

    // Visual
    const BRAND_RGB = [0, 51, 102]; // similar a tu ejemplo
    const BORDER_RGB = [0, 0, 0];

    const gen = formatGeneratedAt();

    // Título: "Cronograma de pago 06 Enero 2026" (usa fecha de inicio)
    const monthsES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
    const fi = state.inputs.fechaInicioUTC;
    const dd = String(fi.getUTCDate()).padStart(2, "0");
    const mesNombre = monthsES[fi.getUTCMonth()];
    const yyyy = fi.getUTCFullYear();
    const tituloCrono = `Cronograma de pago ${dd} ${mesNombre} ${yyyy}`;

    // ===== MEMBRETE (logo + TASATOP + meta) =====
    let logoDataUrl = null;
    try {
      logoDataUrl = await getLogoDataUrl();
    } catch {
      // Si fallara, igual imprime texto (pero con weserv debería salir)
      logoDataUrl = null;
    }

    if (logoDataUrl) {
      doc.addImage(logoDataUrl, "PNG", margin, 14, 52, 52);
    }

    const textX = margin + (logoDataUrl ? (52 + 10) : 0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("TASATOP", textX, 30);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("Cronograma de Inversión", textX, 44);
    doc.text(`Generado: ${gen}`, textX, 58);

    // Título grande
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(tituloCrono, margin, 86);

    // ===== BLOQUE AZUL (como imagen) + PLAZO EN DÍAS =====
    const sum = state.inputs;
    const plazoDias = Number(sum.plazo) * 30; // mostrado (estético) como en tu ejemplo

    const boxX = margin;
    const boxY = 98;
    const boxW = pageW - margin * 2;
    const boxH = 78;

    doc.setFillColor(...BRAND_RGB);
    doc.rect(boxX, boxY, boxW, boxH, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);

    // 4 columnas: TA | Monto | Producto | Plazo (DÍAS)
    const col1 = boxX + 18;
    const col2 = boxX + boxW * 0.28;
    const col3 = boxX + boxW * 0.53;
    const col4 = boxX + boxW * 0.78;
    const rowA = boxY + 22;
    const rowB = boxY + 48;

    // Fila 1
    doc.text("TA:", col1, rowA);
    doc.text(formatTA(sum.tasaEA), col1, rowA + 14);

    doc.text("Monto Invertido", col2, rowA);
    doc.text(`${sum.moneda} ${formatNumber2(sum.monto)}`, col2, rowA + 14);

    doc.text("Producto", col3, rowA);
    doc.text(String(sum.producto), col3, rowA + 14);

    doc.text("Plazo", col4, rowA);
    doc.text(`${plazoDias} Días`, col4, rowA + 14);

    // Fila 2
    doc.text("Frecuencia", col1, rowB);
    doc.text(String(sum.frecuenciaInteres), col1, rowB + 14);

    doc.text("Tipo tasa", col2, rowB);
    doc.text("Tasa Efectiva Anual", col2, rowB + 14);

    doc.text("Devolución de capital", col3, rowB);
    doc.text(String(sum.frecuenciaCapital), col3, rowB + 14);

    // Opcional (queda como tu ejemplo sin cuarto bloque en fila 2)
    // doc.text("Día de pago", col4, rowB);
    // doc.text(String(obtenerDiaPago(sum.producto)), col4, rowB + 14);

    doc.setTextColor(0, 0, 0);

    // ===== TABLA (estética tipo Excel impreso) =====
    const startY = boxY + boxH + 18;

    const impuestoUI = (v) => {
      const n = Number(v) || 0;
      if (n === 0) return "";
      return `(${formatNumber2(Math.abs(n))})`;
    };

    const head = [[
      "Mes",
      "Fecha de\ncronograma\n(1)",
      "Fecha de\npago (2)",
      "Días",
      "Monto\nbase",
      "Interés\nbruto",
      "Impuesto\n2da\ncateg.",
      "Interés a\nDepositar",
      "Devolución\nCapital",
      "Saldo\nCapital",
      "Total a\ndepositar"
    ]];

    const body = state.result.rows.map(r => ([
      String(r.mes),
      formatDateDDMMYYYY(r.fechaCronoUTC),
      r.mes === 0 ? "" : formatDateDDMMYYYY(r.fechaPagoUTC),
      r.mes === 0 ? "" : String(r.dias),
      formatNumber2(r.montoBase),
      r.mes === 0 ? "" : formatNumber2(r.interesBruto),
      r.mes === 0 ? "" : impuestoUI(r.impuesto),
      r.mes === 0 ? "" : formatNumber2(r.interesDepositar),
      r.mes === 0 ? "" : (r.devolucionCapital ? formatNumber2(r.devolucionCapital) : "--"),
      formatNumber2(r.saldoCapital),
      r.mes === 0 ? "" : formatNumber2(r.totalDepositar)
    ]));

    // Totales (similar a tu ejemplo)
    body.push([
      "", "", "", "", "", "", "Total:",
      formatNumber2(state.result.totals.interesDepositar),
      formatNumber2(state.result.totals.devolucionCapital),
      "",
      formatNumber2(state.result.totals.totalDepositar)
    ]);

    doc.autoTable({
      startY,
      margin: { left: margin, right: margin },
      head,
      body,
      theme: "grid",
      styles: {
        font: "helvetica",
        fontSize: 8.6,
        cellPadding: 4,
        halign: "center",
        valign: "middle",
        lineColor: BORDER_RGB,
        lineWidth: 0.8
      },
      headStyles: {
        fillColor: [255, 255, 255],
        textColor: [0, 0, 0],
        fontStyle: "bold",
        lineColor: BORDER_RGB,
        lineWidth: 0.9
      },
      alternateRowStyles: { fillColor: [255, 255, 255] },
      didParseCell: (data) => {
        const lastRowIndex = body.length - 1;
        if (data.section === "body" && data.row.index === lastRowIndex) {
          data.cell.styles.fontStyle = "bold";
        }
      }
    });

    const filename = `TASATOP_Cronograma_${nowStampYYYYMMDD_HHMMSS()}.pdf`;
    doc.save(filename);
  }

  // =========================
  // EVENTOS
  // =========================
  const state = { inputs: null, result: null };

  function readForm() {
    const fechaInicioUTC = toUTCDateFromInput($("#fechaInicio").value);

    const monto = Number($("#monto").value);
    const moneda = ($("#moneda").value || "").trim();

    const tasaEA_pct = Number($("#tasaEA").value);
    const tasaEA = tasaEA_pct / 100;

    const plazo = Number($("#plazo").value);

    let producto = ($("#producto").value || "").trim();
    if (producto === "OTRO") producto = "OTRO";

    const frecuenciaInteres = ($("#freqInteres").value || "").trim();
    const frecuenciaCapital = ($("#freqCapital").value || "").trim();

    let opcionPrimerPago = ($("#primerPago").value || "").trim();
    if (!opcionPrimerPago) opcionPrimerPago = "Próximo mes";

    return {
      fechaInicioUTC,
      monto,
      moneda,
      tasaEA_pct,
      tasaEA,
      plazo,
      producto,
      frecuenciaInteres,
      frecuenciaCapital,
      opcionPrimerPago
    };
  }

  function onGenerate() {
    clearErrors();
    const raw = readForm();
    const errs = validateInputs(raw);

    if (errs.length) {
      showTopError("Revisa los datos", "Corrige los campos marcados para generar el cronograma.");
      errs.forEach(e => setFieldError(e.field, e.msg));
      $("#btnPdf").disabled = true;
      return;
    }

    const result = generarCronograma({
      fechaInicioUTC: raw.fechaInicioUTC,
      monto: raw.monto,
      moneda: raw.moneda,
      tasaEA: raw.tasaEA,
      plazo: raw.plazo,
      producto: raw.producto,
      frecuenciaInteres: raw.frecuenciaInteres,
      frecuenciaCapital: raw.frecuenciaCapital,
      opcionPrimerPago: raw.opcionPrimerPago
    });

    state.inputs = { ...raw };
    state.result = result;

    renderSummary({
      tasaEA: raw.tasaEA,
      moneda: raw.moneda,
      monto: raw.monto,
      producto: raw.producto,
      plazo: raw.plazo,
      frecuenciaInteres: raw.frecuenciaInteres,
      frecuenciaCapital: raw.frecuenciaCapital,
      opcionPrimerPago: raw.opcionPrimerPago
    });

    renderTable(result);
    $("#btnPdf").disabled = false;
  }

  function onClear() {
    clearErrors();
    $("#form").reset();
    state.inputs = null;
    state.result = null;

    $("#summary").innerHTML = `<div class="summary__empty">Genera el cronograma para ver el resumen.</div>`;
    $("#tbody").innerHTML = `<tr><td colspan="11" class="td-empty">Aún no hay datos. Completa el formulario y genera el cronograma.</td></tr>`;
    $("#tfoot").innerHTML = "";
    $("#rowCount").textContent = "—";
    $("#btnPdf").disabled = true;
  }

  async function onPdf() {
    if (!state.result || !state.inputs) return;
    await exportPDF(state);
  }

  // =========================
  // DOM helpers
  // =========================
  function $(sel) { return document.querySelector(sel); }

  function escapeHtml(str) {
    return String(str ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  // =========================
  // INIT
  // =========================
  function init() {
    $("#generatedAt").textContent = `Generado: ${formatGeneratedAt()}`;

    // Intentar precargar dataURL para PDF
    getLogoDataUrl().catch(() => { /* no-op */ });

    $("#btnGenerate").addEventListener("click", onGenerate);
    $("#btnClear").addEventListener("click", onClear);
    $("#btnPdf").addEventListener("click", onPdf);

    $("#form").addEventListener("submit", (e) => {
      e.preventDefault();
      onGenerate();
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
