import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcrypt";
import type { QueryResultRow } from "pg";
import { ApiError } from "../src/errors/ApiError.js";
import type {
  UsuarioAdministrativo,
  UsuarioAuthRecord,
  UsuarioManagementStore,
  UsuarioNovo,
} from "../src/models/Usuario.js";
import { UsuarioRepository } from "../src/repositories/usuario.repository.js";
import type { UsuarioDatabasePool } from "../src/repositories/usuario.repository.js";
import { loginSchema } from "../src/schemas/auth.schema.js";
import {
  atualizarUsuarioSchema,
  criarUsuarioSchema,
  trocarSenhaInicialSchema,
} from "../src/schemas/usuario.schema.js";
import { UsuarioService } from "../src/services/usuario.service.js";

const publicUuid = "d9428888-122b-4f4a-9b2d-3e6f4a123456";
const publicId = `usr_${publicUuid}`;

function createQueryExecutor(
  rows: QueryResultRow[],
  onQuery?: (queryText: string, values?: unknown[]) => void,
): UsuarioDatabasePool {
  return {
    async query<Row extends QueryResultRow>(
      queryText: string,
      values?: unknown[],
    ): Promise<{ rows: Row[] }> {
      onQuery?.(queryText, values);
      return { rows: rows as Row[] };
    },
    async connect() {
      throw new Error("Conexão transacional não esperada neste teste.");
    },
  };
}

function createTransactionalPool(
  onQuery: (
    queryText: string,
    values?: unknown[],
  ) => QueryResultRow[] | Promise<QueryResultRow[]>,
): UsuarioDatabasePool {
  const client = {
    async query<Row extends QueryResultRow>(
      queryText: string,
      values?: unknown[],
    ): Promise<{ rows: Row[] }> {
      return { rows: (await onQuery(queryText, values)) as Row[] };
    },
    release() {},
  };

  return {
    async query<Row extends QueryResultRow>(): Promise<{ rows: Row[] }> {
      throw new Error("Consulta fora da transação não esperada neste teste.");
    },
    async connect() {
      return client;
    },
  };
}

test("login normaliza o e-mail sem alterar a senha", () => {
  const result = loginSchema.parse({
    email: "  ALUNO@EXEMPLO.EDU.BR ",
    senha: " senha com espaços ",
  });

  assert.equal(result.email, "aluno@exemplo.edu.br");
  assert.equal(result.senha, " senha com espaços ");
});

test("login rejeita senha vazia ou acima de 72 bytes UTF-8", () => {
  assert.equal(
    loginSchema.safeParse({
      email: "aluno@exemplo.edu.br",
      senha: "😀".repeat(18),
    }).success,
    true,
  );
  assert.equal(
    loginSchema.safeParse({
      email: "aluno@exemplo.edu.br",
      senha: "😀".repeat(19),
    }).success,
    false,
  );
  assert.equal(
    loginSchema.safeParse({
      email: "aluno@exemplo.edu.br",
      senha: "",
    }).success,
    false,
  );
});

test("troca de senha inicial exige senha nova diferente da temporária", () => {
  const payload = {
    senha_atual: "senha-temporaria-segura",
    nova_senha: "senha-nova-segura-123",
  };

  assert.equal(trocarSenhaInicialSchema.safeParse(payload).success, true);
  assert.equal(
    trocarSenhaInicialSchema.safeParse({
      senha_atual: payload.senha_atual,
      nova_senha: payload.senha_atual,
    }).success,
    false,
  );
});

test("atualização de usuário aceita campos aprovados e rejeita payload vazio ou protegido", () => {
  assert.equal(
    atualizarUsuarioSchema.safeParse({
      email: " COORDENACAO@EXEMPLO.EDU.BR ",
      nome: " Coordenação ",
      perfil: "COORDENADOR",
    }).success,
    true,
  );
  assert.equal(atualizarUsuarioSchema.safeParse({}).success, false);
  assert.equal(
    atualizarUsuarioSchema.safeParse({ ativo: false }).success,
    false,
  );
  assert.equal(
    atualizarUsuarioSchema.safeParse({ senha_hash: "hash" }).success,
    false,
  );
});

test("serviço verifica a senha temporária e salva somente o novo hash", async () => {
  const id = "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const currentPassword = "senha-temporaria-segura";
  const newPassword = "senha-nova-segura-123";
  const currentHash = await bcrypt.hash(currentPassword, 4);
  const authRecord: UsuarioAuthRecord = {
    id,
    email: "aluno@exemplo.edu.br",
    nome: "Aluno de teste",
    perfil: "ALUNO",
    ativo: true,
    senhaHash: currentHash,
    trocaSenhaObrigatoria: true,
  };
  let savedCurrentHash: string | undefined;
  let savedNewHash: string | undefined;
  const store: UsuarioManagementStore = {
    async findAuthRecordByEmail() {
      return null;
    },
    async findAuthRecordById(userId) {
      return userId === id ? authRecord : null;
    },
    async findAuthStateById() {
      return null;
    },
    async findPublicById() {
      return null;
    },
    async findProfileById() {
      return null;
    },
    async listUsers() {
      return [];
    },
    async createUser() {
      throw new Error("Criação não esperada neste teste.");
    },
    async updateUser() {
      return null;
    },
    async setUserActive() {
      return null;
    },
    async changeInitialPassword(_userId, previousHash, nextHash) {
      savedCurrentHash = previousHash;
      savedNewHash = nextHash;
    },
  };
  const service = new UsuarioService(store);
  const validInput = trocarSenhaInicialSchema.parse({
    senha_atual: currentPassword,
    nova_senha: newPassword,
  });
  const invalidInput = trocarSenhaInicialSchema.parse({
    senha_atual: "outra-senha-temporaria",
    nova_senha: newPassword,
  });

  await assert.rejects(
    service.changeInitialPassword(id, invalidInput),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      error.code === "SENHA_ATUAL_INVALIDA",
  );
  assert.equal(savedNewHash, undefined);

  await service.changeInitialPassword(id, validInput);

  assert.equal(savedCurrentHash, currentHash);
  assert.ok(savedNewHash);
  assert.equal(await bcrypt.compare(newPassword, savedNewHash), true);
  assert.equal(await bcrypt.compare(currentPassword, savedNewHash), false);
});

test("criação de usuário exige dados específicos de aluno e rejeita campos extras", () => {
  const aluno = criarUsuarioSchema.safeParse({
    nome: " Aluno de teste ",
    email: " ALUNO@EXEMPLO.EDU.BR ",
    senha: "senha-com-12-caracteres",
    perfil: "ALUNO",
    matricula: " MAT-123 ",
    categoria_deficiencia: "CEGO",
  });

  assert.equal(aluno.success, true);
  if (aluno.success && aluno.data.perfil === "ALUNO") {
    assert.equal(aluno.data.email, "aluno@exemplo.edu.br");
    assert.equal(aluno.data.matricula, "MAT-123");
  }
  assert.equal(
    criarUsuarioSchema.safeParse({
      nome: "Aluno de teste",
      email: "aluno@exemplo.edu.br",
      senha: "senha-com-12-caracteres",
      perfil: "ALUNO",
    }).success,
    false,
  );
  assert.equal(
    criarUsuarioSchema.safeParse({
      nome: "Professor de teste",
      email: "professor@exemplo.edu.br",
      senha: "senha-com-12-caracteres",
      perfil: "PROFESSOR",
      categoria_deficiencia: "CEGO",
    }).success,
    false,
  );
});

test("atualização exige senha com 12 a 72 bytes UTF-8", () => {
  assert.equal(
    atualizarUsuarioSchema.safeParse({ senha: "123456789012" }).success,
    true,
  );
  assert.equal(
    atualizarUsuarioSchema.safeParse({ senha: "12345678901" }).success,
    false,
  );
  assert.equal(
    atualizarUsuarioSchema.safeParse({ senha: "😀".repeat(6) }).success,
    false,
  );
  assert.equal(
    atualizarUsuarioSchema.safeParse({ senha: "😀".repeat(19) }).success,
    false,
  );
  assert.equal(
    atualizarUsuarioSchema.safeParse({ senha: "😀".repeat(18) }).success,
    true,
  );
});

test("repositório busca por e-mail com parâmetro e mapeia perfil/hash interno", async () => {
  let capturedQuery = "";
  let capturedValues: unknown[] | undefined;
  const repository = new UsuarioRepository(
    createQueryExecutor(
      [
        {
          id: publicUuid,
          email: "aluno@exemplo.edu.br",
          nome: "Aluno de teste",
          perfil: "ALUNO",
          ativo: true,
          senha_hash: "$2b$12$hash-sintetico",
          troca_senha_obrigatoria: false,
        },
      ],
      (queryText, values) => {
        capturedQuery = queryText;
        capturedValues = values;
      },
    ),
  );

  const user = await repository.findAuthRecordByEmail(
    "aluno@exemplo.edu.br' OR 1=1 --",
  );

  assert.deepEqual(capturedValues, ["aluno@exemplo.edu.br' OR 1=1 --"]);
  assert.match(capturedQuery, /lower\(u\.email\) = lower\(\$1\)/);
  assert.equal(user?.id, publicId);
  assert.equal(user?.perfil, "ALUNO");
  assert.equal(user?.senhaHash, "$2b$12$hash-sintetico");
  assert.equal(user?.trocaSenhaObrigatoria, false);
});

test("repositório lê estado de sessão sem buscar ou expor hash", async () => {
  let capturedQuery = "";
  const repository = new UsuarioRepository(
    createQueryExecutor(
      [
        {
          id: publicUuid,
          email: "aluno@exemplo.edu.br",
          nome: "Aluno de teste",
          perfil: "ALUNO",
          ativo: true,
          troca_senha_obrigatoria: true,
        },
      ],
      (queryText) => {
        capturedQuery = queryText;
      },
    ),
  );

  const state = await repository.findAuthStateById(publicId);

  assert.equal(state?.trocaSenhaObrigatoria, true);
  assert.equal(capturedQuery.includes("senha_hash"), false);
});

test("repositório não retorna usuário público com hash e consulta por UUID público", async () => {
  let capturedQuery = "";
  let capturedValues: unknown[] | undefined;
  const repository = new UsuarioRepository(
    createQueryExecutor(
      [
        {
          id: publicUuid,
          email: "aluno@exemplo.edu.br",
          nome: "Aluno de teste",
          perfil: "ALUNO",
          ativo: true,
        },
      ],
      (queryText, values) => {
        capturedQuery = queryText;
        capturedValues = values;
      },
    ),
  );

  const user = await repository.findPublicById(publicId);

  assert.deepEqual(capturedValues, [publicUuid]);
  assert.match(capturedQuery, /u\.public_id = \$1::uuid/);
  assert.doesNotMatch(capturedQuery, /senha_hash/);
  assert.deepEqual(user, {
    id: publicId,
    email: "aluno@exemplo.edu.br",
    nome: "Aluno de teste",
    perfil: "ALUNO",
    ativo: true,
  });
});

test("repositório não consulta IDs públicos malformados", async () => {
  let queryCalled = false;
  const repository = new UsuarioRepository(
    createQueryExecutor([], () => {
      queryCalled = true;
    }),
  );

  assert.equal(await repository.findPublicById("123"), null);
  assert.equal(await repository.findPublicById("usr_not-a-uuid"), null);
  assert.equal(queryCalled, false);
});

test("repositório rejeita perfil desconhecido retornado pelo banco", async () => {
  const repository = new UsuarioRepository(
    createQueryExecutor([
      {
        id: publicUuid,
        email: "aluno@exemplo.edu.br",
        nome: "Aluno de teste",
        perfil: "PERFIL_INVALIDO",
        ativo: true,
        senha_hash: "$2b$12$hash-sintetico",
      },
    ]),
  );

  await assert.rejects(
    repository.findAuthRecordByEmail("aluno@exemplo.edu.br"),
    /Código de perfil desconhecido no banco de dados/,
  );
});

test("repositório impede desativar o último coordenador e reverte a transação", async () => {
  const statements: string[] = [];
  const repository = new UsuarioRepository(
    createTransactionalPool((queryText) => {
      statements.push(queryText);
      if (queryText.includes("WHERE codigo = 'COORDENADOR'")) {
        return [{ id: "1" }];
      }
      if (queryText.includes("FOR UPDATE OF u")) {
        return [{ id: "20", perfil: "COORDENADOR", ativo: true }];
      }
      if (queryText.includes("has_other_active")) {
        return [{ has_other_active: false }];
      }
      if (queryText.includes("WHERE u.public_id = $1::uuid")) {
        return [{ id: "10", perfil: "COORDENADOR", ativo: true }];
      }
      return [];
    }),
  );

  await assert.rejects(
    repository.setUserActive(
      "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      false,
      "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 409 &&
      error.code === "ULTIMO_COORDENADOR_ATIVO",
  );
  assert.ok(statements.includes("ROLLBACK"));
  assert.equal(
    statements.some((queryText) => queryText.includes("SET ativo =")),
    false,
  );
});

test("repositório mapeia conflito concorrente de e-mail sem expor SQL", async () => {
  const statements: string[] = [];
  const repository = new UsuarioRepository(
    createTransactionalPool((queryText) => {
      statements.push(queryText);
      if (queryText.includes("WHERE codigo = 'COORDENADOR'")) {
        return [{ id: "1" }];
      }
      if (queryText.includes("WHERE u.public_id = $1::uuid")) {
        return [{ id: "10", perfil: "COORDENADOR", ativo: true }];
      }
      if (queryText.includes("INSERT INTO public.usuarios")) {
        throw Object.assign(new Error("Detalhe interno do PostgreSQL."), {
          code: "23505",
          constraint: "uq_usuarios_email_normalizado",
        });
      }
      return [];
    }),
  );

  await assert.rejects(
    repository.createUser(
      {
        nome: "Professor de teste",
        email: "professor@exemplo.edu.br",
        senhaHash: "$2b$12$hash-sintetico",
        perfil: "PROFESSOR",
      },
      "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 409 &&
      error.code === "EMAIL_DUPLICADO" &&
      !error.message.includes("PostgreSQL"),
  );
  assert.ok(statements.includes("ROLLBACK"));
});

test("repositório preserva o perfil de aluno quando há registros vinculados", async () => {
  const statements: string[] = [];
  const repository = new UsuarioRepository(
    createTransactionalPool((queryText) => {
      statements.push(queryText);
      if (queryText.includes("WHERE codigo = 'COORDENADOR'")) {
        return [{ id: "1" }];
      }
      if (queryText.includes("FOR UPDATE OF u")) {
        return [{ id: "20", perfil: "ALUNO", ativo: true }];
      }
      if (queryText.includes("WHERE u.public_id = $1::uuid")) {
        return [{ id: "10", perfil: "COORDENADOR", ativo: true }];
      }
      if (queryText.includes("DELETE FROM public.alunos")) {
        throw Object.assign(new Error("Registro vinculado."), {
          code: "23503",
          constraint: "solicitacoes_id_aluno_fkey",
        });
      }
      return [];
    }),
  );

  await assert.rejects(
    repository.updateUser(
      "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      { perfil: "PROFESSOR" },
      "usr_bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 409 &&
      error.code === "PERFIL_COM_DADOS_VINCULADOS",
  );
  assert.ok(statements.includes("ROLLBACK"));
  assert.equal(
    statements.some((queryText) => queryText.startsWith("UPDATE public.usuarios")),
    false,
  );
});

test("repositório confirma troca temporária atomicamente e audita sem credenciais", async () => {
  const statements: string[] = [];
  let auditValues: unknown[] | undefined;
  const oldHash = "$2b$12$hash-temporario-sintetico";
  const newHash = "$2b$12$hash-novo-sintetico";
  const repository = new UsuarioRepository(
    createTransactionalPool((queryText, values) => {
      statements.push(queryText);
      if (queryText.includes("FOR UPDATE OF u")) {
        return [
          {
            id: "10",
            perfil: "ALUNO",
            ativo: true,
            senha_hash: oldHash,
            troca_senha_obrigatoria: true,
          },
        ];
      }
      if (queryText.includes("UPDATE public.usuarios")) {
        return [{ id: "10" }];
      }
      if (queryText.includes("INSERT INTO public.auditoria")) {
        auditValues = values;
      }
      return [];
    }),
  );

  await repository.changeInitialPassword(publicId, oldHash, newHash);

  assert.ok(statements.includes("BEGIN"));
  assert.ok(statements.includes("COMMIT"));
  assert.equal(
    statements.some((queryText) =>
      queryText.includes("troca_senha_obrigatoria = FALSE"),
    ),
    true,
  );
  assert.deepEqual(auditValues, ["10", "ALUNO", "ALTERAR_SENHA_INICIAL", publicId, "{}"]);
  assert.equal(JSON.stringify(auditValues).includes(oldHash), false);
  assert.equal(JSON.stringify(auditValues).includes(newHash), false);
});

test("serviço de criação persiste hash e nunca encaminha a senha original", async () => {
  let inserted: UsuarioNovo | undefined;
  let creatorId: string | undefined;
  const created: UsuarioAdministrativo = {
    id: publicId,
    nome: "Aluno de teste",
    email: "aluno@exemplo.edu.br",
    perfil: "ALUNO",
    ativo: true,
    matricula: "MAT-123",
    categoria_deficiencia: "CEGO",
  };
  const store: UsuarioManagementStore = {
    async findAuthRecordByEmail(): Promise<UsuarioAuthRecord | null> {
      return null;
    },
    async findAuthRecordById(): Promise<UsuarioAuthRecord | null> {
      return null;
    },
    async findAuthStateById() {
      return null;
    },
    async findPublicById() {
      return null;
    },
    async findProfileById() {
      return null;
    },
    async listUsers() {
      return [];
    },
    async createUser(input, actorId) {
      inserted = input;
      creatorId = actorId;
      return created;
    },
    async changeInitialPassword() {
      throw new Error("Troca de senha não esperada neste teste.");
    },
    async updateUser() {
      return null;
    },
    async setUserActive() {
      return null;
    },
  };
  const service = new UsuarioService(store);
  const input = criarUsuarioSchema.parse({
    nome: "Aluno de teste",
    email: "ALUNO@EXEMPLO.EDU.BR",
    senha: "senha-sintetica-longa",
    perfil: "ALUNO",
    matricula: "MAT-123",
    categoria_deficiencia: "CEGO",
  });

  const result = await service.createUser(input, {
    id: "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    perfil: "COORDENADOR",
    trocaSenhaObrigatoria: false,
  });

  assert.equal(result.id, publicId);
  assert.equal(creatorId, "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  assert.ok(inserted);
  assert.equal("senha" in inserted, false);
  assert.equal(
    await bcrypt.compare("senha-sintetica-longa", inserted.senhaHash),
    true,
  );
});

test("serviço impede coordenador de alterar o próprio perfil", async () => {
  let updateCalled = false;
  const store: UsuarioManagementStore = {
    async findAuthRecordByEmail(): Promise<UsuarioAuthRecord | null> {
      return null;
    },
    async findAuthRecordById(): Promise<UsuarioAuthRecord | null> {
      return null;
    },
    async findAuthStateById() {
      return null;
    },
    async findPublicById() {
      return null;
    },
    async findProfileById() {
      return null;
    },
    async listUsers() {
      return [];
    },
    async createUser() {
      throw new Error("Criação não esperada neste teste.");
    },
    async updateUser() {
      updateCalled = true;
      return null;
    },
    async changeInitialPassword() {
      throw new Error("Troca de senha não esperada neste teste.");
    },
    async setUserActive() {
      return null;
    },
  };
  const service = new UsuarioService(store);
  const id = "usr_aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

  await assert.rejects(
    service.updateUser(
      id,
      { perfil: "ALUNO" },
      { id, perfil: "COORDENADOR", trocaSenhaObrigatoria: false },
    ),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 403 &&
      error.code === "PERMISSAO_NEGADA",
  );
  assert.equal(updateCalled, false);
});

test("serviço não inventa perfil para usuário sem registro relacionado", async () => {
  const store: UsuarioManagementStore = {
    async findAuthRecordByEmail(): Promise<UsuarioAuthRecord | null> {
      return null;
    },
    async findAuthRecordById(): Promise<UsuarioAuthRecord | null> {
      return null;
    },
    async findAuthStateById() {
      return null;
    },
    async findPublicById() {
      return null;
    },
    async findProfileById() {
      return null;
    },
    async listUsers() {
      return [];
    },
    async createUser() {
      throw new Error("Criação não esperada neste teste.");
    },
    async updateUser() {
      return null;
    },
    async changeInitialPassword() {
      throw new Error("Troca de senha não esperada neste teste.");
    },
    async setUserActive() {
      return null;
    },
  };
  const service = new UsuarioService(store);

  await assert.rejects(
    service.getProfile(publicId),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 404 &&
      error.code === "PERFIL_NAO_ENCONTRADO",
  );
});
