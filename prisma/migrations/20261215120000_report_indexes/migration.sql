-- CreateIndex
CREATE INDEX "Dealer_state_idx" ON "Dealer"("state");

-- CreateIndex
CREATE INDEX "Dealer_city_idx" ON "Dealer"("city");

-- CreateIndex
CREATE INDEX "Dealer_type_idx" ON "Dealer"("type");

-- CreateIndex
CREATE INDEX "Project_createdAt_idx" ON "Project"("createdAt");

-- CreateIndex
CREATE INDEX "Project_testProductName_idx" ON "Project"("testProductName");

-- CreateIndex
CREATE INDEX "RequestForm_submittedAt_idx" ON "RequestForm"("submittedAt");

