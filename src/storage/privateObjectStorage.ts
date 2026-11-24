export interface PrivateObjectStorage {
  put(
    objectPath: string,
    content: Buffer,
    options: { contentType: "application/pdf" },
  ): Promise<void>;
  remove(objectPath: string): Promise<void>;
  get(objectPath: string): Promise<Buffer>;
}
