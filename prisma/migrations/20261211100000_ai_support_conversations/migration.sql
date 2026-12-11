CREATE TABLE "AiSupportConversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiSupportConversation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AiSupportMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "sources" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiSupportMessage_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AiSupportConversation_userId_key"
ON "AiSupportConversation"("userId");

CREATE INDEX "AiSupportConversation_expiresAt_idx"
ON "AiSupportConversation"("expiresAt");

CREATE INDEX "AiSupportMessage_conversationId_createdAt_idx"
ON "AiSupportMessage"("conversationId", "createdAt");

ALTER TABLE "AiSupportConversation"
ADD CONSTRAINT "AiSupportConversation_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AiSupportMessage"
ADD CONSTRAINT "AiSupportMessage_conversationId_fkey"
FOREIGN KEY ("conversationId") REFERENCES "AiSupportConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
