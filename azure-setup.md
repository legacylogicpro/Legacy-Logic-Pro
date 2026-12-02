# Azure Setup Guide for Legacy Logic Pro Backend

This guide outlines all the resources, environment variables, GitHub Secrets, and Azure CLI commands needed to provision and deploy the Legacy Logic Pro backend to **Azure Container Apps**.

---

## 1. Resources Needed

- **Resource Group**: `legacy-logic-pro-rg`
- **Region**: E.g., `centralindia`, `eastus`, or your preferred region
- **Container Apps Environment**: `legacy-logic-pro-env`
- **Container App**: `legacy-logic-pro-backend`

---

## 2. Environment Variables to Set in Azure Container App

Configure these secrets & environment variables in the Azure Container App (moving the values currently hosted in Railway):

| Variable Name | Description | Example / Required Value |
| :--- | :--- | :--- |
| `SUPABASE_URL` | Your Supabase Project URL | `https://your-project.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY`| Service role secret key (never expose to client) | `eyJhbGciOi...` |
| `SUPABASE_JWT_SECRET` | JWT secret for verifying Supabase auth tokens | `your-jwt-secret` |
| `GROQ_API_KEY` | Groq API key for Llama 3.3 70B AI Assistant | `gsk_...` |
| `FRONTEND_URL` | Allowed frontend origins for CORS | `https://legacylogicpro.vercel.app,https://www.legacylogicpro.me,https://legacylogicpro.me` |
| `FRONTEND_ORIGIN` | Allowed frontend origin | `https://legacylogicpro.vercel.app,https://www.legacylogicpro.me,https://legacylogicpro.me` |

---

## 3. GitHub Secrets to Add

In your GitHub repository (**Settings → Secrets and variables → Actions**), add the following repository secret:

- **`AZURE_CREDENTIALS`**: Service Principal JSON object output by `az ad sp create-for-rbac` (see Azure CLI commands below).
- *(Note: `GITHUB_TOKEN` is automatically provided by GitHub Actions — no manual configuration needed).*

---

## 4. Azure CLI Commands for Manual Setup

Run the following commands in Azure CLI (or Azure Cloud Shell):

### A. Log in and register providers
```bash
az login

# Register required providers
az provider register --namespace Microsoft.App
az provider register --namespace Microsoft.OperationalInsights
```

### B. Create Resource Group & Container Apps Environment
```bash
# 1. Create Resource Group
az group create \
  --name legacy-logic-pro-rg \
  --location centralindia

# 2. Create Log Analytics Workspace
az monitor log-analytics workspace create \
  --resource-group legacy-logic-pro-rg \
  --workspace-name legacy-logic-pro-logs

# 3. Create Container Apps Environment
az containerapp env create \
  --name legacy-logic-pro-env \
  --resource-group legacy-logic-pro-rg \
  --location centralindia
```

### C. Create Azure Service Principal for GitHub Actions
Replace `<SUBSCRIPTION_ID>` with your Azure subscription ID:
```bash
az ad sp create-for-rbac \
  --name "sp-legacy-logic-pro-github" \
  --role contributor \
  --scopes /subscriptions/<SUBSCRIPTION_ID>/resourceGroups/legacy-logic-pro-rg \
  --json-auth
```
> **Important**: Copy the entire JSON output from this command and paste it as the `AZURE_CREDENTIALS` secret in your GitHub repository.

### D. Initial Container App Creation (Placeholder or initial image)
```bash
az containerapp create \
  --name legacy-logic-pro-backend \
  --resource-group legacy-logic-pro-rg \
  --environment legacy-logic-pro-env \
  --image mcr.microsoft.com/k8se/quickstart:latest \
  --target-port 8000 \
  --ingress external \
  --min-replicas 1 \
  --max-replicas 3 \
  --cpu 0.5 \
  --memory 1.0Gi \
  --env-vars \
    SUPABASE_URL="https://your-project.supabase.co" \
    SUPABASE_SERVICE_ROLE_KEY="your-service-role-key" \
    SUPABASE_JWT_SECRET="your-jwt-secret" \
    GROQ_API_KEY="your-groq-key" \
    FRONTEND_URL="https://legacylogicpro.vercel.app,https://www.legacylogicpro.me,https://legacylogicpro.me" \
    FRONTEND_ORIGIN="https://legacylogicpro.vercel.app,https://www.legacylogicpro.me,https://legacylogicpro.me"
```

---

## 5. After Deployment Checklist

1. **Obtain the Azure Container App URL**:
   ```bash
   az containerapp show \
     --name legacy-logic-pro-backend \
     --resource-group legacy-logic-pro-rg \
     --query properties.configuration.ingress.fqdn -o tsv
   ```
   This gives an FQDN such as: `https://legacy-logic-pro-backend.<random>.centralindia.azurecontainerapps.io`

2. **Update Vercel Environment Variables**:
   - Go to your Vercel project settings: **Settings → Environment Variables**
   - Update `NEXT_PUBLIC_API_URL` to your Azure Container App URL:
     ```
     NEXT_PUBLIC_API_URL=https://legacy-logic-pro-backend.<random>.azurecontainerapps.io
     ```
   - Redeploy the frontend in Vercel to pick up the updated URL.

3. **Verify Health Endpoint**:
   - Visit `https://legacy-logic-pro-backend.<random>.azurecontainerapps.io/` or trigger a test request from the frontend to confirm end-to-end connectivity.
