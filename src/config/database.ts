import dotenv from "dotenv";
import mongoose from "mongoose";

dotenv.config();

const password = process.env.MONGO_PASS;
const user = process.env.MONGO_USER;
const dbName = process.env.MONGO_DB || "public_exame_db";

const MONGODB_URI = `mongodb+srv://${user}:${password}@lawsuitcluster.hy4iiwm.mongodb.net/${dbName}?retryWrites=true&w=majority`;

export async function connectDB(): Promise<void> {
  if (!user || !password) {
    console.error("❌ Variáveis MONGO_USER ou MONGO_PASS não definidas no .env");
    process.exit(1);
  }

  try {
    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 30000,
      connectTimeoutMS: 30000,
    });
    console.log(`✅ Conectado ao MongoDB (${dbName}) com sucesso!`);
  } catch (error) {
    console.error("❌ Erro ao conectar ao MongoDB:", error);
    process.exit(1);
  }
}
