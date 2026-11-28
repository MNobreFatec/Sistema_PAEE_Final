import { ApiError } from "../errors/ApiError.js";

export interface PageCursor {
  sortValue: string;
  publicId: string;
}

const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function invalidCursor(): ApiError {
  return new ApiError(
    400,
    "VALIDACAO_ERRO",
    "O cursor de paginação é inválido.",
  );
}

export function encodePageCursor(cursor: PageCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodePageCursor(
  token: string | undefined,
  isValidSortValue: (value: string) => boolean,
): PageCursor | null {
  if (token === undefined) {
    return null;
  }
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(token)) {
    throw invalidCursor();
  }

  let decoded: unknown;
  try {
    const bytes = Buffer.from(token, "base64url");
    if (bytes.toString("base64url") !== token) {
      throw invalidCursor();
    }
    decoded = JSON.parse(bytes.toString("utf8"));
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    throw invalidCursor();
  }

  if (
    typeof decoded !== "object" ||
    decoded === null ||
    !("sortValue" in decoded) ||
    !("publicId" in decoded) ||
    typeof decoded.sortValue !== "string" ||
    typeof decoded.publicId !== "string" ||
    !uuidV4Pattern.test(decoded.publicId) ||
    !isValidSortValue(decoded.sortValue)
  ) {
    throw invalidCursor();
  }

  return {
    sortValue: decoded.sortValue,
    publicId: decoded.publicId.toLowerCase(),
  };
}
