import type { QueryResultRow } from "pg";
import {
  PERFIS_PAEE,
  type PerfilPaee,
  type UsuarioAuthRecord,
  type UsuarioPublico,
} from "../models/Usuario.js";

interface UsuarioAuthRow extends QueryResultRow {
  id: string;
  email: string;
  nome: string;
  perfil: string;
  ativo: boolean;
  senha_hash: string;
}

interface UsuarioPublicRow extends QueryResultRow {
  id: string;
  email: string;
  nome: string;
  perfil: string;
  ativo: boolean;
}

export interface UsuarioQueryExecutor {
  query<Row extends QueryResultRow>(
    queryText: string,
    values?: unknown[],
  ): Promise<{ rows: Row[] }>;
}

const usuarioPublicIdPrefix = "usr_";
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isPerfilPaee(value: string): value is PerfilPaee {
  return PERFIS_PAEE.some((perfil) => perfil === value);
}

function parsePerfil(value: string): PerfilPaee {
  if (!isPerfilPaee(value)) {
    throw new Error("Código de perfil desconhecido no banco de dados.");
  }

  return value;
}

function formatUsuarioPublicId(uuid: string): string {
  return `${usuarioPublicIdPrefix}${uuid.toLowerCase()}`;
}

function parseUsuarioPublicId(id: string): string | null {
  if (!id.startsWith(usuarioPublicIdPrefix)) {
    return null;
  }

  const uuid = id.slice(usuarioPublicIdPrefix.length);
  return uuidPattern.test(uuid) ? uuid.toLowerCase() : null;
}

export class UsuarioRepository {
  constructor(private readonly pool: UsuarioQueryExecutor) {}

  async findAuthRecordByEmail(
    email: string,
  ): Promise<UsuarioAuthRecord | null> {
    const result = await this.pool.query<UsuarioAuthRow>(
      `SELECT
         u.public_id::text AS id,
         u.email,
         u.nome,
         tu.codigo AS perfil,
         u.ativo,
         u.senha_hash
       FROM public.usuarios AS u
       JOIN public.tipos_usuario AS tu
         ON tu.id_tipo_usuario = u.id_tipo_usuario
       WHERE lower(u.email) = lower($1)
       LIMIT 1`,
      [email],
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      id: formatUsuarioPublicId(row.id),
      email: row.email,
      nome: row.nome,
      perfil: parsePerfil(row.perfil),
      ativo: row.ativo,
      senhaHash: row.senha_hash,
    };
  }

  async findPublicById(id: string): Promise<UsuarioPublico | null> {
    const publicId = parseUsuarioPublicId(id);
    if (!publicId) {
      return null;
    }

    const result = await this.pool.query<UsuarioPublicRow>(
      `SELECT
         u.public_id::text AS id,
         u.email,
         u.nome,
         tu.codigo AS perfil,
         u.ativo
       FROM public.usuarios AS u
       JOIN public.tipos_usuario AS tu
         ON tu.id_tipo_usuario = u.id_tipo_usuario
       WHERE u.public_id = $1::uuid`,
      [publicId],
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      id: formatUsuarioPublicId(row.id),
      email: row.email,
      nome: row.nome,
      perfil: parsePerfil(row.perfil),
      ativo: row.ativo,
    };
  }
}
