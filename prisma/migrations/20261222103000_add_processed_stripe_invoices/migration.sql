CREATE TABLE "processed_stripe_invoices" (
    "invoiceId" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_stripe_invoices_pkey" PRIMARY KEY ("invoiceId")
);
