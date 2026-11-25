import assert from "node:assert/strict";
import test from "node:test";
import {
  ApiClientError,
  apiRequest,
  apiRequestVoid,
  clearSession,
  getAccessToken,
  setAccessToken,
} from "../frontend/js/api.js";
import {
  atualizarStatusSolicitacao,
  criarDesignacao,
  criarSolicitacao,
  listarAlunos,
  listarDesignacoes,
  listarHistoricoAluno,
  listarSolicitacoes,
  listarUsuarios,
  obterSolicitacao,
} from "../frontend/js/solicitacoes-api.js";

function installBrowserGlobals() {
  const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  const originalStorage = Object.getOwnPropertyDescriptor(
    globalThis,
    "sessionStorage",
  );
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const values = new Map<string, string>();
  const events: Event[] = [];
  const storage = {
    getItem(key: string) {
      return values.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      values.set(key, value);
    },
    removeItem(key: string) {
      values.delete(key);
    },
  };

  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: storage,
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      dispatchEvent(event: Event) {
        events.push(event);
        return true;
      },
    },
  });

  return {
    events,
    values,
    restore() {
      if (originalFetch) {
        Object.defineProperty(globalThis, "fetch", originalFetch);
      } else {
        Reflect.deleteProperty(globalThis, "fetch");
      }

      if (originalStorage) {
        Object.defineProperty(globalThis, "sessionStorage", originalStorage);
      } else {
        Reflect.deleteProperty(globalThis, "sessionStorage");
      }

      if (originalWindow) {
        Object.defineProperty(globalThis, "window", originalWindow);
      } else {
        Reflect.deleteProperty(globalThis, "window");
      }
    },
  };
}

test("cliente usa a API versionada, mantém headers e envia bearer token", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  setAccessToken("token-de-teste");

  globalThis.fetch = async (input, init) => {
    assert.equal(String(input), "/api/v1/itens");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("Authorization"), "Bearer token-de-teste");
    assert.equal(headers.get("Content-Type"), "application/json");
    assert.equal(headers.get("X-Trace-Id"), "trace-de-teste");

    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  const result = await apiRequest<{ ok: boolean }>("/itens", {
    method: "POST",
    headers: { "X-Trace-Id": "trace-de-teste" },
    body: JSON.stringify({ nome: "item" }),
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(getAccessToken(), "token-de-teste");
});

test("módulo de solicitações usa rotas versionadas e payloads contratuais", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  setAccessToken("token-de-teste");
  const requests: Array<{
    url: string;
    method: string;
    body: string | undefined;
  }> = [];

  globalThis.fetch = async (input, init) => {
    requests.push({
      url: String(input),
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? init.body : undefined,
    });
    return new Response("[]", {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  await criarSolicitacao({ motivo: "Apoio nas atividades" });
  await listarSolicitacoes();
  await obterSolicitacao("sol_11111111-1111-4111-8111-111111111111");
  await atualizarStatusSolicitacao(
    "sol_11111111-1111-4111-8111-111111111111",
    "EM_ANALISE",
  );
  await listarAlunos();
  await listarUsuarios();
  await listarHistoricoAluno("alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  await criarDesignacao({
    aluno_id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    assistente_id: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    data_inicio: "2026-02-01",
    data_fim: null,
  });
  await listarDesignacoes();

  assert.deepEqual(
    requests.map(({ url, method }) => [url, method]),
    [
      ["/api/v1/solicitacoes", "POST"],
      ["/api/v1/solicitacoes", "GET"],
      ["/api/v1/solicitacoes/sol_11111111-1111-4111-8111-111111111111", "GET"],
      ["/api/v1/solicitacoes/sol_11111111-1111-4111-8111-111111111111/status", "PATCH"],
      ["/api/v1/alunos", "GET"],
      ["/api/v1/usuarios", "GET"],
      ["/api/v1/alunos/alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/historico", "GET"],
      ["/api/v1/designacoes", "POST"],
      ["/api/v1/designacoes", "GET"],
    ],
  );
  assert.deepEqual(JSON.parse(requests[0]?.body ?? "null"), {
    motivo: "Apoio nas atividades",
  });
  assert.deepEqual(JSON.parse(requests[3]?.body ?? "null"), {
    status: "EM_ANALISE",
  });
  assert.deepEqual(JSON.parse(requests[7]?.body ?? "null"), {
    aluno_id: "alu_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    assistente_id: "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    data_inicio: "2026-02-01",
    data_fim: null,
  });
});

test("cliente não define Content-Type em FormData", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);

  globalThis.fetch = async (_input, init) => {
    assert.equal(new Headers(init?.headers).has("Content-Type"), false);
    return new Response(JSON.stringify({ id: "anexo_teste" }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  };

  const body = new FormData();
  body.set("arquivo", "conteúdo");
  const result = await apiRequest<{ id: string }>("/anexos", {
    method: "POST",
    body,
  });

  assert.equal(result.id, "anexo_teste");
});

test("cliente converte envelope de erro e mantém detalhes válidos", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        erro: {
          codigo: "VALIDACAO_INVALIDA",
          mensagem: "Verifique os campos.",
          detalhes: [
            { campo: "email", mensagem: "Formato inválido." },
            { campo: 42, mensagem: "Detalhe inválido." },
          ],
        },
      }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );

  await assert.rejects(apiRequest("/login"), (error: unknown) => {
    assert.ok(error instanceof ApiClientError);
    assert.equal(error.status, 400);
    assert.equal(error.code, "VALIDACAO_INVALIDA");
    assert.equal(error.message, "Verifique os campos.");
    assert.deepEqual(error.details, [
      { campo: "email", mensagem: "Formato inválido." },
    ]);
    return true;
  });
});

test("cliente usa erro genérico seguro quando a resposta HTTP não tem envelope", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);

  globalThis.fetch = async () =>
    new Response("<html>detalhe interno</html>", { status: 503 });

  await assert.rejects(apiRequest("/health"), (error: unknown) => {
    assert.ok(error instanceof ApiClientError);
    assert.equal(error.status, 503);
    assert.equal(error.code, "ERRO_HTTP");
    assert.equal(error.message.includes("detalhe interno"), false);
    return true;
  });
});

test("cliente diferencia rede indisponível e repassa cancelamento", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);

  globalThis.fetch = async () => {
    throw new TypeError("detalhe da rede");
  };

  await assert.rejects(apiRequest("/health"), (error: unknown) => {
    assert.ok(error instanceof ApiClientError);
    assert.equal(error.status, 0);
    assert.equal(error.code, "REDE_INDISPONIVEL");
    assert.equal(error.message.includes("detalhe da rede"), false);
    return true;
  });

  const abortController = new AbortController();
  abortController.abort();
  const abortError = new DOMException("Aborted", "AbortError");
  globalThis.fetch = async () => {
    throw abortError;
  };

  await assert.rejects(
    apiRequest("/health", { signal: abortController.signal }),
    (error: unknown) => error === abortError,
  );
});

test("apiRequest exige JSON e apiRequestVoid aceita somente 204", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);

  globalThis.fetch = async () => new Response(null, { status: 204 });

  await assert.rejects(apiRequest("/recurso"), (error: unknown) => {
    assert.ok(error instanceof ApiClientError);
    assert.equal(error.code, "RESPOSTA_SEM_CORPO");
    return true;
  });
  await assert.doesNotReject(apiRequestVoid("/recurso"));

  globalThis.fetch = async () => new Response(null, { status: 200 });
  await assert.rejects(apiRequestVoid("/recurso"), (error: unknown) => {
    assert.ok(error instanceof ApiClientError);
    assert.equal(error.code, "RESPOSTA_INESPERADA");
    return true;
  });
});

test("401 limpa a sessão e notifica que a autenticação expirou", async (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  setAccessToken("token-expirado");
  sessionStorage.setItem("paee_usuario", "{}");

  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        erro: { codigo: "TOKEN_INVALIDO", mensagem: "Sessão expirada." },
      }),
      { status: 401, headers: { "Content-Type": "application/json" } },
    );

  await assert.rejects(apiRequest("/usuarios/me"), ApiClientError);

  assert.equal(getAccessToken(), null);
  assert.equal(sessionStorage.getItem("paee_usuario"), null);
  assert.equal(browser.events.length, 1);
  assert.equal(browser.events[0]?.type, "paee:session-expired");
});

test("clearSession remove somente os dados da sessão PAEE", (context) => {
  const browser = installBrowserGlobals();
  context.after(browser.restore);
  sessionStorage.setItem("paee_token", "token");
  sessionStorage.setItem("paee_usuario", "{}");
  sessionStorage.setItem("outra_chave", "mantida");

  clearSession();

  assert.equal(sessionStorage.getItem("paee_token"), null);
  assert.equal(sessionStorage.getItem("paee_usuario"), null);
  assert.equal(sessionStorage.getItem("outra_chave"), "mantida");
});
