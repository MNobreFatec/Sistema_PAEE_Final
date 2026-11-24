import { ApiError } from "../errors/ApiError.js";
import type { PrivateObjectStorage } from "./privateObjectStorage.js";

export interface SupabaseStorageConfig {
  url?: string | undefined;
  serviceRoleKey?: string | undefined;
  bucket: string;
}

const storageUnavailable = () =>
  new ApiError(
    503,
    "STORAGE_INDISPONIVEL",
    "O armazenamento privado não está configurado ou está indisponível.",
  );

function encodeObjectPath(objectPath: string): string {
  const segments = objectPath.split("/");
  if (
    segments.length !== 2 ||
    segments.some(
      (segment) =>
        segment.length === 0 ||
        segment === "." ||
        segment === ".." ||
        /[\\\u0000-\u001f\u007f]/.test(segment),
    )
  ) {
    throw new ApiError(
      500,
      "CAMINHO_STORAGE_INVALIDO",
      "O caminho interno do anexo é inválido.",
    );
  }

  return segments.map(encodeURIComponent).join("/");
}

export class SupabasePrivateObjectStorage implements PrivateObjectStorage {
  constructor(
    private readonly config: SupabaseStorageConfig,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  private get settings(): { baseUrl: string; key: string } {
    if (!this.config.url || !this.config.serviceRoleKey) {
      throw storageUnavailable();
    }

    return {
      baseUrl: this.config.url.replace(/\/+$/, ""),
      key: this.config.serviceRoleKey,
    };
  }

  private async request(
    objectPath: string,
    init: RequestInit,
  ): Promise<Response> {
    const { baseUrl, key } = this.settings;
    const encodedPath = encodeObjectPath(objectPath);
    const url =
      `${baseUrl}/storage/v1/object/` +
      `${encodeURIComponent(this.config.bucket)}/${encodedPath}`;

    let response: Response;
    try {
      response = await this.fetcher(url, {
        ...init,
        headers: {
          ...init.headers,
          apikey: key,
          authorization: `Bearer ${key}`,
        },
      });
    } catch {
      console.error("A requisição ao Supabase Storage falhou.");
      throw storageUnavailable();
    }

    if (!response.ok) {
      console.error(
        `O Supabase Storage respondeu com HTTP ${response.status}.`,
      );
      throw storageUnavailable();
    }

    return response;
  }

  async put(
    objectPath: string,
    content: Buffer,
    options: { contentType: "application/pdf" },
  ): Promise<void> {
    await this.request(objectPath, {
      method: "POST",
      headers: {
        "content-type": options.contentType,
        "x-upsert": "false",
      },
      body: new Uint8Array(content),
    });
  }

  async remove(objectPath: string): Promise<void> {
    encodeObjectPath(objectPath);
    const { baseUrl, key } = this.settings;
    let response: Response;
    try {
      response = await this.fetcher(
        `${baseUrl}/storage/v1/object/${encodeURIComponent(this.config.bucket)}`,
        {
          method: "DELETE",
          headers: {
            apikey: key,
            authorization: `Bearer ${key}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ prefixes: [objectPath] }),
        },
      );
    } catch {
      console.error("A requisição ao Supabase Storage falhou.");
      throw storageUnavailable();
    }

    if (!response.ok) {
      console.error(
        `O Supabase Storage respondeu com HTTP ${response.status}.`,
      );
      throw storageUnavailable();
    }
  }

  async get(objectPath: string): Promise<Buffer> {
    const response = await this.request(objectPath, { method: "GET" });
    return Buffer.from(await response.arrayBuffer());
  }
}
