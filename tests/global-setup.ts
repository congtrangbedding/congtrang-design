import "dotenv/config";
import { prepareTestDatabase } from "./helpers/test-db";

export default async function setup() {
  await prepareTestDatabase();
}
