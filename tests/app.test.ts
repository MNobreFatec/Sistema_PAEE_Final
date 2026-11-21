import assert from "node:assert/strict";
import { once } from "node:events";
import type { Server } from "node:http";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.js";

let server: Server;
let baseUrl: string;

before(async () => {
  server = createApp().listen(0);
  await once(server, "listening");

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
});

test("GET /health retorna o estado do servidor", async () => {
  const response = await fetch(`${baseUrl}/health`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("rota desconhecida usa o formato comum de erro", async () => {
  const response = await fetch(`${baseUrl}/nao-existe`);
  const body = await response.json();

  assert.equal(response.status, 404);
  assert.equal(body.erro.codigo, "ROTA_NAO_ENCONTRADA");
});

test("JSON malformado retorna erro de cliente sem detalhes internos", async () => {
  const response = await fetch(`${baseUrl}/api/v1/recurso-de-teste`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{",
  });
  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(body.erro.codigo, "JSON_INVALIDO");
  assert.equal("stack" in body, false);
});