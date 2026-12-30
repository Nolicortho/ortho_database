/* 線上患者資料庫的設定。
   GOOGLE_CLIENT_ID：Google Cloud 申請的「網頁應用程式」用戶端 ID（步驟在 README.md）。
   它本來就是公開的，可以放在這裡；「用戶端密鑰」（Client secret）用不到，絕對不要貼進來。 */
window.DB_CONFIG = {
  GOOGLE_CLIENT_ID: '235195176072-b9ouvuljoskpjkuqh68ok39k2lhlo4fp.apps.googleusercontent.com',                                          // 例如 '1234567890-abcdefg.apps.googleusercontent.com'
  DB_FOLDER_NAME: 'Nolic_DB',                                    // B 帳號 Google Drive 裡的資料夾名稱
  ORTHO_REPORT_URL: 'https://nolicortho.github.io/ortho_report/',
};
