# Project Rules — MovePhotosVk

## VK Mini Apps Deployment

- **Default to `dev` only:** When deploying to VK Mini Apps hosting (`app_id: 54291183`), **always update only the `dev` version by default** (`MINI_APPS_ENVIRONMENT=dev`, via `npm run deploy`).
- **Production requires explicit request:** **Never** update the production version (both `dev` and `production`) unless the user explicitly asks to deploy to production or update both versions (`npm run deploy:prod`).
- Remember that `vk-miniapps-deploy` without `MINI_APPS_ENVIRONMENT` updates both `dev` and `production`, so never invoke bare `vk-miniapps-deploy` unless explicitly asked to update both.
- **Bump app revision on every upload:** Before each upload/deploy to VK Mini Apps hosting, increment the last revision segment of the version string (`4.0.1` → `4.0.2` … `4.0.99`; keep `4.0.` unchanged unless explicitly asked) in both `src/config/constants.ts` (`APP_CONFIG.APP_VERSION`) and `package.json` (`version`), then rebuild so the footer displays the new revision (`v4.0.X`).
