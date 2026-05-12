// AUTO-GENERATED FILE. DO NOT EDIT DIRECTLY.
// Generated from config/runtime-env.json by scripts/sync-runtime-config.js.
export const runtimeConfig = {
  "environmentKey": "integration",
  "environmentLabel": "联调",
  "core": {
    "appName": "牧云智养",
    "envId": "cloudbase-9gykb9ii5234d97c",
    "clientId": "cloudbase-9gykb9ii5234d97c",
    "region": "ap-shanghai",
    "publishableKey": "eyJhbGciOiJSUzI1NiIsImtpZCI6IjlkMWRjMzFlLWI0ZDAtNDQ4Yi1hNzZmLWIwY2M2M2Q4MTQ5OCJ9.eyJpc3MiOiJodHRwczovL2Nsb3VkYmFzZS05Z3lrYjlpaTUyMzRkOTdjLmFwLXNoYW5naGFpLnRjYi1hcGkudGVuY2VudGNsb3VkYXBpLmNvbSIsInN1YiI6ImFub24iLCJhdWQiOiJjbG91ZGJhc2UtOWd5a2I5aWk1MjM0ZDk3YyIsImV4cCI6NDA3ODkxMzY3MSwiaWF0IjoxNzc1MjMwNDcxLCJub25jZSI6Ik42LXRETllJUm5pWWdxUmJucUJpYlEiLCJhdF9oYXNoIjoiTjYtdEROWUlSbmlZZ3FSYm5xQmliUSIsIm5hbWUiOiJBbm9ueW1vdXMiLCJzY29wZSI6ImFub255bW91cyIsInByb2plY3RfaWQiOiJjbG91ZGJhc2UtOWd5a2I5aWk1MjM0ZDk3YyIsIm1ldGEiOnsicGxhdGZvcm0iOiJQdWJsaXNoYWJsZUtleSJ9LCJ1c2VyX3R5cGUiOiIiLCJjbGllbnRfdHlwZSI6ImNsaWVudF91c2VyIiwiaXNfc3lzdGVtX2FkbWluIjpmYWxzZX0.PB33buiaDG_Mb6s8mJCHKI9bfehwNlLUjIfr6bowZtWC5wbXrvUnecJ-wxo9LGjIj6Mqm3QgtCpw5tSR7j_q5wEYitET5TuN7qKU3gzyKaZZImjKlXhL-jW6MSWeML6h1WEQAK16rbkLbEoHesa6ML0g2V1j7Qubh476PN2WNjmn1dFI5suVxKW7aT0d5leGKTv8HYjD3uYdWgy0fAw3hQ5iWGxhhlfUwG8e7h9xmWyV9SAgUgNhvKRPzkJCRqOCtCmMmv8mZ18hmJlRaaoQ_8WnLTvj2M0hvWg6YJRKNH_vyIWWE9R9ofrVjDyoNz14F-XvRO8lWccAGBnW5PHpFQ"
  },
  "display": {
    "packageName": "个人版",
    "staticDomain": "https://cloudbase-9gykb9ii5234d97c-1418983597.tcloudbaseapp.com",
    "functions": [
      {
        "name": "authSession",
        "status": "Active",
        "description": "会话初始化"
      },
      {
        "name": "bff",
        "status": "Active",
        "description": "业务动作分发"
      },
      {
        "name": "scheduler",
        "status": "Active",
        "description": "调度任务执行"
      },
      {
        "name": "seedTemplates",
        "status": "Active",
        "description": "模板与能力包初始化"
      },
      {
        "name": "getOpenId",
        "status": "Active",
        "description": "基础云能力验证"
      }
    ]
  },
  "catalog": [
    {
      "key": "integration",
      "label": "联调",
      "envId": "cloudbase-9gykb9ii5234d97c",
      "region": "ap-shanghai",
      "packageName": "个人版",
      "staticDomain": "https://cloudbase-9gykb9ii5234d97c-1418983597.tcloudbaseapp.com"
    },
    {
      "key": "testing",
      "label": "测试",
      "envId": "cloudbase-9gykb9ii5234d97c",
      "region": "ap-shanghai",
      "packageName": "个人版",
      "staticDomain": "https://cloudbase-9gykb9ii5234d97c-1418983597.tcloudbaseapp.com"
    },
    {
      "key": "production",
      "label": "生产",
      "envId": "cloudbase-9gykb9ii5234d97c",
      "region": "ap-shanghai",
      "packageName": "个人版",
      "staticDomain": "https://cloudbase-9gykb9ii5234d97c-1418983597.tcloudbaseapp.com"
    }
  ]
};

export const environmentCatalog = runtimeConfig.catalog;
export const activeEnvironmentKey = runtimeConfig.environmentKey;
export const activeEnvironmentLabel = runtimeConfig.environmentLabel;
export const cloudbaseConfig = {
  env: runtimeConfig.core.envId,
  clientId: runtimeConfig.core.clientId,
  region: runtimeConfig.core.region,
  accessKey: runtimeConfig.core.publishableKey,
};

export const runtimeMeta = {
  appName: runtimeConfig.core.appName,
  envId: runtimeConfig.core.envId,
  region: runtimeConfig.core.region,
  packageName: runtimeConfig.display.packageName,
  staticDomain: runtimeConfig.display.staticDomain,
  functions: runtimeConfig.display.functions,
  environmentKey: runtimeConfig.environmentKey,
  environmentLabel: runtimeConfig.environmentLabel,
};
