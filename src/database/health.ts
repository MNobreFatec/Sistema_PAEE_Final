export interface DatabaseProbe {
  query(sql: string): Promise<unknown>;
}

export async function checkDatabase(database: DatabaseProbe): Promise<void> {
  await database.query("SELECT 1");
}
