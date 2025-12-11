const express = require("express");
const axios = require("axios");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.urlencoded({ extended: true }));

function encodeDataUrl(text) {
  return "data:text/plain;charset=utf-8," + encodeURIComponent(text || "");
}

function collectSessionsFromSchedule(node, out) {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const n of node) collectSessionsFromSchedule(n, out);
    return;
  }
  if (node.code && node.title) {
    out.push(`${node.code} — ${node.title}`);
  }
  for (const key of Object.keys(node)) {
    collectSessionsFromSchedule(node[key], out);
  }
}

app.get("/", (req, res) => {
  res.send(`
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Dump re:Invent (favoritos + asistidas)</title>
  <style>
    body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; max-width: 900px; margin: 40px auto; padding: 0 16px; }
    textarea, input[type=text] { width: 100%; box-sizing: border-box; font-family: monospace; }
    label { font-weight: 600; display: block; margin-top: 16px; }
    small { color: #555; display: block; margin-top: 4px; }
    button { margin-top: 24px; padding: 8px 16px; font-size: 15px; cursor: pointer; }
    .box { border: 1px solid #ddd; padding: 16px; border-radius: 6px; background: #fafafa; }
    h1 { font-size: 20px; }
    ul { line-height: 1.6; }
    a.button { display: inline-block; margin: 8px 0; padding: 6px 12px; border-radius: 4px; border: 1px solid #444; text-decoration: none; color: #000; }
    pre { background: #f5f5f5; padding: 12px; border-radius: 6px; max-height: 300px; overflow: auto; }
  </style>
</head>
<body>
  <h1>Dump re:Invent — Favoritos + Asistidas</h1>
  <p class="box">
    <b>Cómo usar:</b><br>
    1) Abrí <b>https://catalog.awsevents.com</b> y logueate.<br>
    2) DevTools → pestaña <b>Network</b> → recargá la página.<br>
    3) Filtrá por <b>myData</b> y abrí la request <code>/api/myData</code>.<br>
    4) En <b>Request Headers</b>, clic derecho → <b>"Copy value"</b> sobre:<br>
    &nbsp;&nbsp;- <code>cookie</code><br>
    &nbsp;&nbsp;- <code>rfapiprofileid</code><br>
    &nbsp;&nbsp;- <code>rfauthtoken</code><br>
    5) Pegá cada valor abajo. <b>No escribas a mano, no copies seleccionando con el mouse.</b>
  </p>

  <form method="POST" action="/dump">
    <label for="cookie">cookie</label>
    <textarea id="cookie" name="cookie" rows="4" required></textarea>
    <small>
      Pegá <b>solo</b> el valor del header <code>cookie</code>.<br>
      No incluyas <code>cookie:</code> delante.<br>
      Debe quedar TODO en una sola línea.<br>
      Si ves el caracter <b>…</b>, copiaste mal (se truncó).
    </small>

    <label for="rfapiprofileid">rfapiprofileid</label>
    <input id="rfapiprofileid" name="rfapiprofileid" type="text" required />
    <small>Valor exacto del header <code>rfapiprofileid</code> desde la request <code>/api/myData</code>.</small>

    <label for="rfauthtoken">rfauthtoken</label>
    <input id="rfauthtoken" name="rfauthtoken" type="text" required />
    <small>Valor exacto del header <code>rfauthtoken</code> desde la misma request.</small>

    <button type="submit">Generar dump TXT</button>
  </form>
</body>
</html>
  `);
});

app.post("/dump", async (req, res) => {
  const cookie = (req.body.cookie || "").trim();
  const rfapiprofileid = (req.body.rfapiprofileid || "").trim();
  const rfauthtoken = (req.body.rfauthtoken || "").trim();

  if (!cookie || !rfapiprofileid || !rfauthtoken) {
    return res.status(400).send("Faltan datos. Volvé atrás y completá todos los campos.");
  }

  if (cookie.includes("…")) {
    return res.send(`
<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><title>Error cookie</title></head>
<body>
  <h1>Error en cookie</h1>
  <p>Tu <code>cookie</code> contiene el caracter <b>…</b>. Eso significa que la copiaste mal (el navegador truncó el valor).</p>
  <p>Volvé a DevTools → Network → <b>myData</b> → Headers → Request Headers, clic derecho sobre <b>cookie</b> → <b>"Copy value"</b> (no selecciones a mano).</p>
  <p><a href="/">Volver al formulario</a></p>
</body>
</html>
    `);
  }

  const client = axios.create({
    baseURL: "https://catalog.awsevents.com",
    headers: {
      cookie,
      rfapiprofileid,
      rfauthtoken,
      accept: "application/json",
      "user-agent": "Mozilla/5.0",
    },
    timeout: 15000,
  });

  let data;
  try {
    const resp = await client.get("/api/myData");
    data = resp.data;
  } catch (err) {
    let msg = "Error llamando a /api/myData.<br>";
    if (err.response) {
      msg += `HTTP ${err.response.status} - ${err.response.statusText}<br>`;
      msg += "Probablemente la cookie o los tokens estén vencidos.";
    } else {
      msg += err.message;
    }
    return res.send(`
<!doctype html>
<html lang="es">
<head><meta charset="utf-8"><title>Error API</title></head>
<body>
  <h1>Error al consultar la API de re:Invent</h1>
  <p>${msg}</p>
  <p><a href="/">Volver e intentar de nuevo</a></p>
</body>
</html>
    `);
  }

  // guarda agenda.json local para debugging / uso extra
  try {
    require("fs").writeFileSync("agenda.json", JSON.stringify(data, null, 2), "utf8");
  } catch (_) {}

  // FAVORITOS: sessionInterests con type == "Interested"
  const sessionInterests = Array.isArray(data.sessionInterests) ? data.sessionInterests : [];
  const favorites = sessionInterests
    .filter((s) => s && s.type === "Interested" && s.code && s.title)
    .map((s) => `${s.code} — ${s.title}`);
  const favoritosUnicos = [...new Set(favorites)].sort();
  const favoritosText = favoritosUnicos.join("\n") + (favoritosUnicos.length ? "\n" : "");

  // ASISTIDAS / EN AGENDA: mySchedule
  const asistidas = [];
  if (data.mySchedule) {
    collectSessionsFromSchedule(data.mySchedule, asistidas);
  }
  const asistidasUnicas = [...new Set(asistidas)].sort();
  const asistidasText = asistidasUnicas.join("\n") + (asistidasUnicas.length ? "\n" : "");

  // TOTAL
  const totalUnico = [...new Set([...favoritosUnicos, ...asistidasUnicas])].sort();
  const totalText = totalUnico.join("\n") + (totalUnico.length ? "\n" : "");

  const favUrl = encodeDataUrl(favoritosText);
  const asisUrl = encodeDataUrl(asistidasText);
  const totalUrl = encodeDataUrl(totalText);

  res.send(`
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Dump generado</title>
  <style>
    body { font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; max-width: 900px; margin: 40px auto; padding: 0 16px; }
    pre { background: #f5f5f5; padding: 12px; border-radius: 6px; max-height: 300px; overflow: auto; }
    a.button { display: inline-block; margin: 8px 0; padding: 6px 12px; border-radius: 4px; border: 1px solid #444; text-decoration: none; color: #000; }
  </style>
</head>
<body>
  <h1>Dump generado</h1>
  <p>Listados generados con tu agenda actual.</p>

  <h2>Favoritos (${favoritosUnicos.length})</h2>
  <p><a class="button" href="${favUrl}" download="favoritos.txt">Descargar favoritos.txt</a></p>
  <pre>${favoritosText ? favoritosText.replace(/</g, "&lt;") : "(sin favoritos detectados)"}</pre>

  <h2>Asistidas / en agenda (${asistidasUnicas.length})</h2>
  <p><a class="button" href="${asisUrl}" download="asistidas.txt">Descargar asistidas.txt</a></p>
  <pre>${asistidasText ? asistidasText.replace(/</g, "&lt;") : "(sin sesiones en agenda detectadas)"}</pre>

  <h2>Total (favoritos + asistidas, sin duplicados) (${totalUnico.length})</h2>
  <p><a class="button" href="${totalUrl}" download="sesiones_total.txt">Descargar sesiones_total.txt</a></p>
  <pre>${totalText ? totalText.replace(/</g, "&lt;") : "(sin sesiones totales)"}</pre>

  <p><a href="/">Volver al formulario</a></p>
</body>
</html>
  `);
});

app.listen(PORT, () => {
  console.log(`Servidor escuchando en http://localhost:${PORT}`);
  console.log(`Abrí http://localhost:${PORT} en tu navegador.`);
});