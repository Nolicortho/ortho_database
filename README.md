# 患者資料庫（線上唯讀版）

在別的診所看病人照片、報告、口掃用的網頁。登入 B 帳號的 Google，直接讀 B 帳號雲端硬碟裡的 `Nolic_DB` 資料夾。
只有讀取權限，網頁不能新增、修改、刪除任何檔案。

資料從哪裡來：ortho_suite 的「患者資料庫 → ☁ 推送至線上資料庫」（或 `sync_patient_db.bat`）把副本單向推送到 `Nolic_DB`。

## 第一次設定（只做一次）
### 1. B 帳號的資料夾
1. 在電腦的 Google Drive 電腦版加入 B 帳號，會多一個磁碟機（例如 `H:`）。
2. 在 B 帳號的「我的雲端硬碟」建立資料夾 `Nolic_DB`。不要用共用資料夾。
3. 打開工作站的「患者資料庫 → ⚙ 資料夾」，填 `H:\我的雲端硬碟\Nolic_DB`，儲存，再按「☁ 推送至線上資料庫」。第一次要做所有照片，會比較久；中斷了再按一次會接著做。

### 2. Google 的用戶端 ID
1. 開 https://console.cloud.google.com/ ，建立一個專案。
2. 到「API 和服務 → 程式庫」，搜尋 **Google Drive API**，按「啟用」。
3. 到「OAuth 同意畫面」（新版叫 Google Auth Platform）：使用者類型選「外部」，發布狀態保持「測試中」，並在「測試使用者」加入 **B 帳號的 Gmail**。沒加的帳號不能登入。
4. 到「憑證／用戶端 → 建立 OAuth 用戶端 ID」，類型選「網頁應用程式」。「已授權的 JavaScript 來源」加這三個：
   - `http://localhost`
   - `http://localhost:8010`
   - `https://nolicortho.github.io`（只到網域，後面不要加資料夾名稱）

   「已授權的重新導向 URI」不用填。
5. 複製用戶端 ID（結尾是 `.apps.googleusercontent.com`），貼到 `config.js` 的 `GOOGLE_CLIENT_ID`。**用戶端密鑰用不到，不要貼。**
6. 雙擊 `start.bat` 試用。登入時會出現「Google 尚未驗證這個應用程式」，因為這是自己用的，按「繼續」。

### 3. 放上網
1. 在 GitHub 建立一個空白的儲存庫（現在用的是 `ortho_database`，網址是 https://nolicortho.github.io/ortho_database/ ）。
2. 雙擊 `connect_github.bat`，照畫面做。
3. 之後有改程式，打開 ortho_suite 的 `start.bat` 時會自動上傳；想立刻上傳就雙擊 `backup_now.bat`。這個資料夾自己的 `start.bat` 不會上傳。

## 平常使用
- 第一次打開是英文。右上角的「中文／EN」可以隨時切換，不會登出，也不會離開正在看的病人；下次打開會記得上次選的語言。
- **待辦進度**：列出工作站首頁的「待診斷」病人，每位還缺 Ceph、Bolton、Dx、Tx、Handout 哪幾項。亮的是還沒做，打勾的是做完了。可以點上面的篩選、打姓名或診所；已經推送到線上的病人，按「病歷 →」直接看照片。
  - 工作站開著時，進度有變就會自動同步（`Nolic_DB/dx_progress.json`），不用按推送。家裡電腦關機時，看到的是最後一次同步的內容；「更新於」是內容最後一次有變動的時間。
  - 剛同步完，按「↻ 重新整理」就會重新讀。
- **手機**：最下面有「待辦進度」「找患者」「資料庫」三顆按鈕。登入後如果有待辦，會先看到待辦進度。放大照片時可以左右滑換張（畫筆開著時不換）。
- **找病人**：按左上角「🔍 搜尋患者」（手機按下面的「找患者」，或鍵盤 `/`），左邊會滑出病人清單。內容和工作站的「患者資料庫」一樣：打姓名、病歷號、診所就會邊打邊找，也可以點標籤；同時點好幾個標籤＝每個都要有。
- 選了病人，清單會自己收起來，並清掉打的字和標籤。按 Esc、×，或旁邊變暗的地方也可以收起來。
- 登入後清單先收著。滑出來就會列出全部病人和人數（和工作站一樣），旁邊有其他病人時請留意。
- 六種檢視：時間軸、口內五張、口外、單一角度、前後比較、模型。點照片放大（下面有檔名），←→ 換張。前後比較可以選好幾個角度，照點選的順序排。
- 「✏ 畫筆」在放大的照片和「前後比較」。不存檔，換照片、換病人、關閉就清掉。
- 「📄 檢視診斷 PDF」預設打開最新的 Diagnosis summary；其他 PDF、舊版本在旁邊的選單。
- 登入約一小時會失效，重新登入後會回到剛才的病人。
- **離開前按「登出並清除畫面」**：Google 的通行碼失效，照片、PDF 分頁、病人資料都清掉。自己按「下載」的檔案會留在那台電腦，要自己刪。

## 放到 iPhone 主畫面
1. 用 iPhone 的 **Safari** 打開 https://nolicortho.github.io/ortho_database/ 。
2. 按「分享」→「加入主畫面」→「加入」。
3. 之後從主畫面的「Nolic DB」圖示打開。登入視窗沒有跳出來時，到「設定 → Safari」關閉「阻擋彈出式視窗」，或改在 Safari 裡登入。

## 檔案
| 檔案 | 用途 |
|---|---|
| `config.js` | 用戶端 ID、資料夾名稱、Ortho Report 網址 |
| `index.html`、`app.css` | 畫面、安全規則（CSP） |
| `drive_api.js` | Google 登入、讀 Drive、檔名對照表、圖片快取 |
| `app.js` | 待辦進度、清單、搜尋、六種檢視、燈箱、畫筆、PDF |
| `i18n.js` | 中英文切換 |
| `manifest.webmanifest`、`assets/icon-*.png` | 手機主畫面的名稱和圖示（用 `logo.webp` 做的） |
| `tools_i18n.js` | 3D 模型工具的英文翻譯（工具本身在 `shared/`，是中文） |
| `shared/` | 從 ortho_suite 複製來的模組，**不要直接改**。要改就改 `ortho_suite/suite/web/`，再雙擊 `update_modules.bat` |
| `tools/` | 本機試用、上傳、帶入模組的 Python 程式 |

## 安全規則（改程式時要保留）
- 權限只能是 `drive.readonly`。
- 通行碼只放在 `drive_api.js` 的變數 `token`。不可以寫進 localStorage、sessionStorage、Cookie。
- 病人姓名、代號不可以放進網址或瀏覽器儲存空間。瀏覽器只記一個 `dbLang`（選了哪個語言）。
- 收起清單、選病人、登出、登入過期時，打的字、標籤、名單都要清空（`app.js` 的 `resetFind`）。搜尋框要保留 `autocomplete="off"`。
- 所有 Drive 請求都用 `cache: 'no-store'`，診所電腦的瀏覽器才不會留下照片。
- 不可以加 Service Worker，也不可以用 IndexedDB、Cache Storage：病人資料會留在手機裡。加入主畫面不需要它。
- 待辦進度（`PROGRESS`）只放在記憶體，登出、登入過期、離開網頁時用 `clearTodo` 清掉。
- CSP 只放行自己和 Google。`oauth2.googleapis.com/revoke` 是登出時讓通行碼失效用的，拿掉的話登出會失敗。
- 這個儲存庫是公開的。`.gitignore` 只放行程式檔，上傳前還會再檢查一次。寫程式和說明時不要寫病人姓名。

## 改文字
- 每段介面文字都要有兩份：`['English', '中文']`。網頁上寫 `data-en`、`data-zh`，程式裡用 `I18N.set` 或 `app.js` 的 `tag()`。
- 清掉文字要用 `I18N.set(元素, '')`，才會連 `data-en`、`data-zh` 一起清掉；只清畫面的話，登出後切換語言會跑回來。
- 更新 `shared/` 以後，如果英文版的模型工具出現中文，就在 `tools_i18n.js` 的 `WORDS` 加一行。

## 版本號
- 三個專案（ortho_suite、ortho_report、ortho_db）用同一種格式：`v年.月.日`，例如 `v2026.12.30`；同一天再更新就在後面加 `.1`、`.2`。
- 這裡的版本號在 `app.js` 最上面的 `window.DB_VERSION`，登入頁最下面會自動顯示。
- 改版時，`index.html` 裡每一個 `?v=` 也要一起改成同樣的數字（例如 `?v=2026.12.30.1`），瀏覽器才不會用舊檔。
