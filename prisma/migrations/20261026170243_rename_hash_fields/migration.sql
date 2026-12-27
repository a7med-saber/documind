-- Rename OTP code hash column
ALTER TABLE "otps"
RENAME COLUMN "codeHash" TO "code";

-- Rename refresh token hash column
ALTER TABLE "refresh_tokens"
RENAME COLUMN "tokenHash" TO "token";

-- Rename password hash column
ALTER TABLE "users"
RENAME COLUMN "passwordHash" TO "password";

-- Rename the unique index
ALTER INDEX "refresh_tokens_tokenHash_key"
RENAME TO "refresh_tokens_token_key";
