# Project Rules — MovePhotosVk

## VK Mini Apps Deployment

- **Default to `dev` only:** When deploying to VK Mini Apps hosting (`app_id: 54291183`), **always update only the `dev` version by default** (`MINI_APPS_ENVIRONMENT=dev`, via `npm run deploy`).
- **Production requires explicit request:** **Never** update the production version (both `dev` and `production`) unless the user explicitly asks to deploy to production or update both versions (`npm run deploy:prod`).
- Remember that `vk-miniapps-deploy` without `MINI_APPS_ENVIRONMENT` updates both `dev` and `production`, so never invoke bare `vk-miniapps-deploy` unless explicitly asked to update both.
