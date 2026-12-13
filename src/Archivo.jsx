import { useState } from "react";
import qrcode from "qrcode-generator";

// Archivo: cajas, bolsas y carpetas ("bultos") con apuntes y evaluaciones de cualquier ciclo.
// Se guardan en el documento raíz del usuario, así no dependen del ciclo que se esté viendo.

// Dirección fija: los QR impresos tienen que abrir siempre la app publicada
const URL_APP = "https://edu-track-peach.vercel.app";
const TIPOS = ["Caja", "Bolsa", "Carpeta"];

const uid = () => Math.random().toString(36).slice(2, 10);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const qrSvg = (id) => {
  const qr = qrcode(0, "M");
  qr.addData(`${URL_APP}/?bulto=${encodeURIComponent(id)}`);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
};

const totalEvals = (b) => b.evaluaciones ?? (b.materias || []).reduce((s, m) => s + (m.evals || 0), 0);

const siguienteCodigo = (bultos) =>
  "B-" + String(Math.max(0, ...bultos.map(b => Number(String(b.codigo).replace(/\D/g, "")) || 0)) + 1).padStart(3, "0");

function imprimir(lista, avisar) {
  const w = window.open("", "_blank");
  if (!w) { avisar("El navegador bloqueó la ventana. Permití las ventanas emergentes para imprimir."); return; }
  const etiquetas = lista.map(b => `
    <div class="et">
      <div class="qr">${qrSvg(b.id)}</div>
      <div class="info">
        <div class="cod">${esc(b.codigo)}</div>
        <div class="tit">${esc(b.tipo)} · Ciclo ${esc(b.ciclo)}</div>
        ${b.curso ? `<div>${esc(b.curso)}</div>` : ""}
        <div class="mats">${esc((b.materias || []).map(m => m.nombre).join(", "))}</div>
      </div>
    </div>`).join("");
  w.document.write(`<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Etiquetas EduTrack</title><style>
    @page{size:A4;margin:10mm}
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:Arial,sans-serif;color:#000;padding:8px}
    .hoja{display:grid;grid-template-columns:repeat(2,92mm);gap:4mm;justify-content:center}
    .et{height:52mm;border:1px dashed #777;border-radius:3mm;padding:3mm;display:flex;gap:3mm;align-items:center;overflow:hidden;break-inside:avoid}
    .qr{width:36mm;flex-shrink:0}.qr svg{display:block;width:100%;height:auto}
    .info{font-size:10pt;line-height:1.3;min-width:0}
    .cod{font-size:22pt;font-weight:800}
    .tit{font-weight:700}
    .mats{font-size:8pt;margin-top:1mm;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}
    @media screen and (max-width:720px){.hoja{grid-template-columns:92mm}}
    </style></head><body><div class="hoja">${etiquetas}</div>
    <script>window.onload=function(){setTimeout(function(){window.print();},300);}<\/script></body></html>`);
  w.document.close();
}

export default function Archivo({ bultos = [], materias = [], cicloActivo, upd, abierto, setAbierto, tema: t, Icon, avisar }) {
  const [busca, setBusca] = useState("");
  const [form, setForm] = useState(null); // null = cerrado
  const [nueva, setNueva] = useState("");
  const [intento, setIntento] = useState(false);

  const ficha = abierto ? bultos.find(b => b.id === abierto) : null;
  const orden = [...bultos].sort((a, b) => String(b.ciclo).localeCompare(String(a.ciclo)) || a.codigo.localeCompare(b.codigo));
  const q = norm(busca.trim());
  const lista = !q ? orden : orden.filter(b => {
    const texto = norm([b.codigo, b.tipo, b.ciclo, b.curso, b.lugar, b.contenido, ...(b.materias || []).map(m => m.nombre)].join(" "));
    return q.split(/\s+/).every(p => texto.includes(p));
  });

  const abrirForm = (b) => {
    setIntento(false); setNueva("");
    setForm(b
      ? { ...b, evaluaciones: b.evaluaciones ?? "" }
      : { id: null, tipo: "Caja", ciclo: cicloActivo, curso: "", materias: [], evaluaciones: "", lugar: "", contenido: "" });
  };
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const tiene = (n) => form.materias.some(m => norm(m.nombre) === norm(n));
  const alternar = (n) => set("materias", tiene(n) ? form.materias.filter(m => norm(m.nombre) !== norm(n)) : [...form.materias, { nombre: n, evals: 0 }]);
  const agregarOtra = () => { const n = nueva.trim(); if (n && !tiene(n)) alternar(n); setNueva(""); };

  const guardar = () => {
    setIntento(true);
    if (!/^\d{4}$/.test(form.ciclo)) { avisar("Falta completar: ciclo lectivo (4 dígitos)"); return; }
    const limpio = {
      ...form,
      id: form.id || uid(),
      codigo: form.codigo || siguienteCodigo(bultos),
      curso: form.curso.trim(), lugar: form.lugar.trim(), contenido: form.contenido.trim(),
      evaluaciones: form.evaluaciones === "" ? null : Number(form.evaluaciones),
    };
    upd("bultos", form.id ? bultos.map(b => b.id === form.id ? limpio : b) : [...bultos, limpio]);
    setForm(null);
    setAbierto(limpio.id);
  };

  const borrar = (b) => {
    if (!window.confirm(`¿Eliminar el bulto ${b.codigo}? Su etiqueta impresa dejará de funcionar.`)) return;
    upd("bultos", bultos.filter(x => x.id !== b.id));
    setAbierto(null);
  };

  const dato = (etiqueta, valor) => valor ? (
    <div><div className="lbl">{etiqueta}</div><div style={{ fontSize: 14, color: t.text, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{valor}</div></div>
  ) : null;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 4 }}>
        <div className="sec-title"><span className="sec-ic"><Icon name="folder" size={19} /></span>Archivo</div>
        <button className="btn btn-primary" onClick={() => abrirForm(null)}><span className="seg-ic"><Icon name="plus" size={15} /></span>Nuevo bulto</button>
      </div>
      <div className="sec-sub">Tus cajas, bolsas y carpetas de todos los ciclos, cada una con su etiqueta QR.</div>

      {bultos.length === 0 ? (
        <div className="card" style={{ textAlign: "center", padding: "34px 20px" }}>
          <div style={{ fontWeight: 700, fontSize: 16, color: t.text, marginBottom: 4 }}>Todavía no hay bultos</div>
          <div style={{ fontSize: 13.5, color: t.text3 }}>Cargá el primero, imprimí su etiqueta y pegala en la caja o bolsa.</div>
        </div>
      ) : (<>
        <div className="rw" style={{ marginBottom: 14 }}>
          <input className="inp" style={{ flex: 1, minWidth: 180, width: "auto" }} value={busca} placeholder="Buscar: historia 2026, placard…" onChange={e => setBusca(e.target.value)} />
          <button className="btn btn-ghost" disabled={!lista.length} onClick={() => imprimir(lista, avisar)}>Imprimir etiquetas ({lista.length})</button>
        </div>
        {lista.length === 0 && <div className="card" style={{ color: t.text3, fontSize: 13.5 }}>No hay bultos que coincidan con la búsqueda.</div>}
        <div className="mat-grid">
          {lista.map(b => (
            <button key={b.id} className="card mat-card" onClick={() => setAbierto(b.id)} style={{ "--mc": "var(--accent)", textAlign: "left", fontFamily: "inherit" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span className="ciclo-year">{b.codigo}</span>
                <span className="chip" style={{ background: t.hover, color: t.text2 }}>{b.tipo} · {b.ciclo}</span>
              </div>
              <div style={{ fontSize: 13, color: t.text2, marginTop: 8, lineHeight: 1.45 }}>{(b.materias || []).map(m => m.nombre).join(", ") || "Sin materias"}</div>
              <div style={{ fontSize: 12, color: t.text3, marginTop: 6 }}>{totalEvals(b)} evaluaciones{b.lugar ? ` · ${b.lugar}` : ""}</div>
            </button>
          ))}
        </div>
      </>)}

      {abierto && !form && (
        <div className="modal-bg" onClick={() => setAbierto(null)}>
          <div className="modal" style={{ maxWidth: 460 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <div style={{ fontWeight: 800, fontSize: 18, color: t.text }}>{ficha ? `${ficha.tipo} ${ficha.codigo}` : "Bulto no encontrado"}</div>
              <button className="icon-btn" aria-label="Cerrar" onClick={() => setAbierto(null)}><Icon name="x" size={16} /></button>
            </div>
            {!ficha ? (
              <div style={{ fontSize: 13.5, color: t.text3, lineHeight: 1.5 }}>Puede que se haya eliminado, que sea de otra cuenta o que todavía no se haya sincronizado.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {dato("Ciclo lectivo", ficha.ciclo)}
                {dato("Curso", ficha.curso)}
                {(ficha.materias || []).length > 0 && (
                  <div>
                    <div className="lbl">Materias</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {ficha.materias.map(m => <span key={m.nombre} className="chip" style={{ background: t.hover, color: t.text2 }}>{m.nombre}{m.evals ? ` · ${m.evals}` : ""}</span>)}
                    </div>
                  </div>
                )}
                {dato("Cantidad de evaluaciones", String(totalEvals(ficha)))}
                {dato("Dónde está guardado", ficha.lugar)}
                {dato("Contenido y notas", ficha.contenido)}
                <div style={{ width: 150, alignSelf: "center", background: "#fff", borderRadius: 10, overflow: "hidden" }} dangerouslySetInnerHTML={{ __html: qrSvg(ficha.id) }} />
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => imprimir([ficha], avisar)}>Imprimir etiqueta</button>
                  <button className="btn btn-ghost" onClick={() => abrirForm(ficha)}>Editar</button>
                  <button className="btn btn-danger" onClick={() => borrar(ficha)}>Eliminar</button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {form && (
        <div className="modal-bg" onClick={() => setForm(null)}>
          <div className="modal" style={{ maxWidth: 500 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <div style={{ fontWeight: 800, fontSize: 16, color: t.text }}>{form.id ? `Editar ${form.codigo}` : "Nuevo bulto"}</div>
              <button className="icon-btn" aria-label="Cerrar" onClick={() => setForm(null)}><Icon name="x" size={16} /></button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div><div className="lbl">Tipo</div>
                <select className="inp" value={form.tipo} onChange={e => set("tipo", e.target.value)}>{TIPOS.map(x => <option key={x}>{x}</option>)}</select>
              </div>
              <div><div className="lbl">Ciclo lectivo</div>
                <input className={`inp${intento && !/^\d{4}$/.test(form.ciclo) ? " err" : ""}`} inputMode="numeric" maxLength={4} value={form.ciclo} onChange={e => set("ciclo", e.target.value.replace(/\D/g, ""))} />
              </div>
              <div style={{ gridColumn: "1/-1" }}><div className="lbl">Curso</div>
                <input className="inp" value={form.curso} placeholder="Ej: 3° Economía" onChange={e => set("curso", e.target.value)} />
              </div>
              <div style={{ gridColumn: "1/-1" }}><div className="lbl">Materias</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
                  {materias.filter(m => !tiene(m.nombre)).map(m => (
                    <button key={m.id} type="button" className="est-chip" onClick={() => alternar(m.nombre)}>{m.nombre}<Icon name="plus" size={12} /></button>
                  ))}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <input className="inp" value={nueva} placeholder="Otra materia (de años anteriores)" onChange={e => setNueva(e.target.value)}
                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); agregarOtra(); } }} />
                  <button type="button" className="btn btn-ghost" onClick={agregarOtra}>Agregar</button>
                </div>
                {form.materias.map((m, i) => (
                  <div key={m.nombre} style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
                    <span style={{ flex: 1, fontSize: 13.5, color: t.text }}>{m.nombre}</span>
                    <input className="inp" style={{ width: 80 }} inputMode="numeric" aria-label={`Evaluaciones de ${m.nombre}`} placeholder="Eval." value={m.evals || ""}
                      onChange={e => set("materias", form.materias.map((x, j) => j === i ? { ...x, evals: Number(e.target.value.replace(/\D/g, "")) } : x))} />
                    <button type="button" className="icon-btn" aria-label={`Quitar ${m.nombre}`} onClick={() => alternar(m.nombre)}><Icon name="x" size={14} /></button>
                  </div>
                ))}
              </div>
              <div style={{ gridColumn: "1/-1" }}><div className="lbl">Total de evaluaciones</div>
                <input className="inp" inputMode="numeric" value={form.evaluaciones} placeholder={`Automático: ${form.materias.reduce((s, m) => s + (m.evals || 0), 0)}`}
                  onChange={e => set("evaluaciones", e.target.value.replace(/\D/g, ""))} />
              </div>
              <div style={{ gridColumn: "1/-1" }}><div className="lbl">Dónde está guardado</div>
                <input className="inp" value={form.lugar} placeholder="Ej: placard, estante de arriba" onChange={e => set("lugar", e.target.value)} />
              </div>
              <div style={{ gridColumn: "1/-1" }}><div className="lbl">Contenido y notas</div>
                <textarea className="inp" rows={3} style={{ resize: "vertical", fontFamily: "inherit" }} value={form.contenido} placeholder="Apuntes, carpetas, trabajos prácticos…" onChange={e => set("contenido", e.target.value)} />
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
              <button data-enter="1" className="btn btn-primary" style={{ flex: 1 }} onClick={guardar}>{form.id ? "Guardar cambios" : "Crear bulto"}</button>
              <button className="btn btn-ghost" onClick={() => setForm(null)}>Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
