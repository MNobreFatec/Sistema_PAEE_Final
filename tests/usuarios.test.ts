import assert from "node:assert/strict";
import test from "node:test";
import type { QueryResultRow } from "pg";
import { UsuarioRepository } from "../src/repositories/usuario.repository.js";
import type { UsuarioQueryExecutor } from "../src/repositories/usuario.repository.js";
import { loginSchema } from "../src/schemas/auth.schema.js";
import {
  atualizarUsuarioSchema,
  criarUsuarioSchema,
} from "../src/schemas/usuario.schema.js";

const publicUuid = "d9428888-122b-4f4a-9b2d-3e6f4a123456";
const publicId = `usr_${publicUuid}`;

function createQueryExecutor(
  rows: QueryResultRow[],
  onQuery?: (queryText: string, values?: unknown[]) => void,
): UsuarioQueryExecutor {
  return {
    async query<Row extends QueryResultRow>(
      queryText: string,
      values?: unknown[],
    ): Promise<{ rows: Row[] }> {
      onQuery?.(queryText, values);
      return { rows: rows as Row[] };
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
  if (aluno.success) {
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
