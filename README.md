<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/app/assets/brand/lockup-night.png">
    <img src="apps/app/assets/brand/lockup.png" alt="Finora" width="190">
  </picture>
</p>

<h1 align="center">Vay thông minh, trả chủ động.</h1>

<p align="center">
  Hiểu mình sẽ trả bao nhiêu trước khi vay.<br>
  Theo dõi từng kỳ và chuẩn bị dòng tiền sau khi vay.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-5.9-235A97?style=for-the-badge&amp;logo=typescript&amp;logoColor=white" alt="TypeScript 5.9">
  <img src="https://img.shields.io/badge/Expo-58-111827?style=for-the-badge&amp;logo=expo&amp;logoColor=white" alt="Expo SDK 58">
  <img src="https://img.shields.io/badge/NestJS-11-B5173A?style=for-the-badge&amp;logo=nestjs&amp;logoColor=white" alt="NestJS 11">
  <img src="https://img.shields.io/badge/Prisma-6-2D3748?style=for-the-badge&amp;logo=prisma&amp;logoColor=white" alt="Prisma 6">
  <img src="https://img.shields.io/badge/PostgreSQL-17-315B7C?style=for-the-badge&amp;logo=postgresql&amp;logoColor=white" alt="PostgreSQL 17">
  <img src="https://img.shields.io/badge/Vercel-111827?style=for-the-badge&amp;logo=vercel&amp;logoColor=white" alt="Vercel">
</p>

<p align="center">
  <a href="https://finoramomo.vercel.app/showcase">Dùng thử</a> ·
  <a href="#giao-diện">Giao diện</a> ·
  <a href="#luồng-dùng-thử">Luồng dùng thử</a> ·
  <a href="#chạy-trên-máy">Chạy trên máy</a> ·
  <a href="#mã-nguồn-và-tài-liệu">Tài liệu kỹ thuật</a> ·
  <a href="#khai-báo-bài-dự-thi-momo">Khai báo dự thi</a>
</p>

---

FINORA là trợ thủ khoản vay dành cho người dùng Việt Nam. Trước khi vay, bạn có thể đối chiếu điều kiện được công bố và mô phỏng từng kỳ trả nợ. Khi đã vay, bạn có thể theo dõi nghĩa vụ đến hạn và xem chúng ảnh hưởng thế nào đến dòng tiền.

**FINORA không cấp tín dụng, không nhận hồ sơ xin vay, không quyết định duyệt vay và không thực hiện thanh toán.**

[Mở FINORA trên web](https://finoramomo.vercel.app/) · [Tải APK Android](https://github.com/teehihi/finora/releases/download/android-v0.1.0/finora.apk)

Trên iPhone, mở [màn đăng nhập](https://finoramomo.vercel.app/auth) bằng Safari rồi chọn **Thêm vào iPhone** để xem cách thêm web app vào Màn hình chính. Đây không phải bản App Store hay file IPA; cách chạy app iOS native nằm ở [phần chạy trên máy](#chạy-trên-máy).

## Giao diện

|                                                                                          Tổng quan                                                                                          |                                                                                         Fin so sánh kỳ hạn                                                                                         |                                                                                         Sổ trả nợ                                                                                          |
| :-----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| [<img src="docs/product-design/media/momo/finora-tong-quan-ios.png" width="225" alt="Tổng quan kỳ trả sắp đến và thao tác nhanh">](docs/product-design/media/momo/finora-tong-quan-ios.png) | [<img src="docs/product-design/media/momo/finora-fin-tu-van-web.jpg" width="225" alt="Fin so sánh hai kỳ hạn vay bằng số liệu đã tính">](docs/product-design/media/momo/finora-fin-tu-van-web.jpg) | [<img src="docs/product-design/media/momo/finora-so-tra-no-web.jpg" width="225" alt="Sổ trả nợ hiển thị tiến độ và lịch các kỳ">](docs/product-design/media/momo/finora-so-tra-no-web.jpg) |

_Ảnh Tổng quan hiển thị giao diện iOS. Các ảnh còn lại trong mục này được chụp từ Expo Web trên Chromium ở chiều rộng 390 px, dùng API local và dữ liệu tổng hợp. Bấm từng ảnh để mở bản đầy đủ._

<details>
<summary>Xem thêm Khoản vay và Bản đồ dòng tiền</summary>

|                                                                                                 Khoản vay                                                                                                 |                                                                                                 Bản đồ dòng tiền                                                                                                  |
| :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| [<img src="docs/product-design/media/momo/finora-khoan-vay-web.jpg" width="225" alt="Khoản vay phân biệt phương án lưu và khoản đang theo dõi">](docs/product-design/media/momo/finora-khoan-vay-web.jpg) | [<img src="docs/product-design/media/momo/finora-dong-tien-tuong-lai-web.jpg" width="225" alt="Dòng tiền tương lai và các giả định mô phỏng">](docs/product-design/media/momo/finora-dong-tien-tuong-lai-web.jpg) |

</details>

**Các màn chính:** Tổng quan tóm tắt kỳ trả và việc cần làm; Khám phá có thư viện và bộ lọc khoản vay; Khoản vay tách phương án lưu khỏi khoản đã theo dõi; Fin giải thích số liệu; Hồ sơ quản lý tài khoản và tùy chọn. Màn Thông báo và Chuẩn bị kỳ trả mở lại đúng ngữ cảnh sau khi đăng nhập.

## Luồng dùng thử

1. **Xem nguồn công bố.** Mở **Khám phá** để xem các sản phẩm từ Home Credit, Shinhan, VPBank và BIDV. Danh mục ghi nguồn và ngày đối chiếu, chưa tự cập nhật theo thời gian thực. Lãi suất quảng cáo không phải mức được báo cho từng người.
2. **Tính với điều khoản bạn nhận được.** Nhập số tiền, lãi suất, kỳ hạn, cách tính lãi và phí theo báo giá của bên cho vay. Finora tính lịch trả từng kỳ. Phí chưa biết không được coi là bằng 0.
3. **Kiểm tra khả năng trả.** Hỏi Fin khoản phải trả ảnh hưởng thế nào đến dòng tiền của bạn, kể cả khi thu nhập giảm hoặc chi phí tăng. Finora tính số tiền trên máy chủ; AI giải thích kết quả.
4. **Rà giấy tờ.** Nhập PDF hoặc ảnh đề nghị vay. Xem trích dẫn theo trang với PDF hoặc các trường OCR, sửa và xác nhận điều khoản trước khi tính lại.
5. **Theo dõi khoản đã vay.** Lưu phương án hoặc xác nhận thêm vào sổ theo dõi, ghi nhận đã trả một phần, mở **Chuẩn bị kỳ trả** và nhận nhắc theo lịch. Phương án lưu không tự tạo nghĩa vụ trả nợ. Bản đồ dòng tiền cho thấy tiền còn lại và dư nợ khi thay đổi giả định.

[Danh mục nguồn công bố](docs/architecture/LOAN_CATALOG.md) · [Dữ liệu tổng hợp cho kiểm thử](docs/evaluation/README.md)

## Chạy trên máy

Cần Node.js 22.20 trở lên thuộc dòng 22.x, pnpm 10.32.1 (khai báo trong `packageManager`), Docker Desktop hoặc Docker Engine có Compose v2 hỗ trợ `up --wait`. Với Node có Corepack, có thể gọi `corepack pnpm` thay cho `pnpm`. Docker phải đang chạy. Ở lần đầu, trình quản lý gói và Docker cần Internet để tải dependency và image. Giải nén mã nguồn hoặc [clone repo FINORA](https://github.com/teehihi/finora), rồi chạy ở thư mục gốc (nơi có `package.json`):

```sh
pnpm install --frozen-lockfile
pnpm run setup
pnpm dev
```

**Dùng đúng `pnpm run setup`.** Cú pháp `pnpm setup` là lệnh tích hợp để cấu hình shell của pnpm. Script của Finora tạo các file môi trường còn thiếu, sinh secret ngẫu nhiên, chờ PostgreSQL healthy, khởi động Mailpit, sinh Prisma Client, áp dụng migration và upsert bốn sản phẩm. Chạy lại giữ dữ liệu và cấu hình hiện có. Nếu tự sao chép file mẫu, đặt `BETTER_AUTH_SECRET` thành secret ngẫu nhiên ít nhất 32 ký tự trước khi chạy API.

Mở [Expo Web](http://localhost:8081), [tình trạng API](http://localhost:3000/health) hoặc [Swagger](http://localhost:3000/docs). Nhập email thử nghiệm (ví dụ `finora-demo@example.test`) rồi mở [Mailpit](http://127.0.0.1:8025) để lấy mã đăng nhập. Mailpit chỉ nhận thư cục bộ. Tài khoản đã đặt mật khẩu có thể đăng nhập bằng mật khẩu. Nếu tài khoản đã bật 2FA, đăng nhập bằng mật khẩu, OTP email hoặc Google vẫn phải qua bước xác thực bổ sung. Passkey đã đăng ký xác minh trên thiết bị và đăng nhập trực tiếp khi môi trường được cấu hình. [OTP và Google](docs/architecture/AUTHENTICATION.md) · [2FA](docs/testing/TOTP-PREVIEW.md) · [Passkey](docs/testing/PASSKEY-PREVIEW.md).

<details>
<summary>Cấu hình mạng và chạy iOS/Android native</summary>

### Cấu hình mạng

| Thiết bị                | Máy chủ API mặc định               | Cách chạy                             |
| ----------------------- | ---------------------------------- | ------------------------------------- |
| Web trên máy phát triển | Hostname của trang, cổng 3000      | Mở localhost:8081                     |
| iOS Simulator           | Metro hiện tại hoặc localhost      | Development build, kết nối với Metro  |
| Android Emulator        | Metro hiện tại hoặc 10.0.2.2       | Development build hoặc Expo Go SDK 58 |
| Điện thoại thật         | Host của Metro hiện tại, cổng 3000 | Cùng Wi-Fi; iOS cần development build |

`pnpm dev`, `pnpm dev:app`, `pnpm dev:api`, `pnpm build` và các lệnh build/dev ở package app tự chạy bước chuẩn bị mạng. Để trống `EXPO_PUBLIC_API_URL` khi chạy local. App development lấy host Metro đang phục vụ bundle; web lấy hostname của trang. API chạy bằng `dev` chỉ bổ sung origin Expo cổng 8081 của các giao diện LAN riêng đang hoạt động, không cộng dồn IP cũ. Lệnh `pnpm expo:lan` vẫn dùng được và chỉ làm bước chuẩn bị này, không ghi IP Wi-Fi vào cấu hình.

Khi chuyển Wi-Fi, kết nối lại máy và điện thoại cùng mạng tin cậy, mở lại địa chỉ web hoặc quét QR Metro hiện tại. Nếu Metro đang giữ QR cũ, dừng và chạy lại `pnpm dev`. Không cần sửa `.env` hay build lại development app chỉ vì IP đổi. Nếu app cũ chứa bundle đã nhúng IP hoặc Metro không còn tải được bundle mới, kết nối lại bằng QR hiện tại; bản standalone cũ có IP nhúng cần build/cài lại một lần với API HTTPS cố định. Nếu vẫn lỗi, mở `http://<IP_MÁY>:3000/health` trên điện thoại để kiểm tra API, tường lửa, quyền mạng cục bộ iOS và mạng khách có chặn thiết bị liên lạc với nhau không.

Các file `.env` có đúng mẫu do script cũ tạo được dọn một lần: bỏ địa chỉ LAN ở app, khôi phục Better Auth về loopback và xóa các origin LAN cũ dạng `http://<IP_RIÊNG>:8081`. Override trong môi trường hoặc `apps/app/.env.local` vẫn được giữ. Nếu bạn chủ ý đặt toàn bộ bộ giá trị giống mẫu LAN cũ, chạy với `FINORA_KEEP_LEGACY_LAN=1` để giữ nguyên. `BETTER_AUTH_URL` cho OAuth là endpoint canonical đã đăng ký, không được tự đổi theo Wi-Fi.

Với preview/production, đặt `EXPO_PUBLIC_API_URL` thành origin HTTPS ổn định, không kèm hậu tố `/api`, trước khi build; cấu hình `BETTER_AUTH_URL` và `WEB_ORIGINS` chính xác phía API. `pnpm --filter @finora/api start` chỉ dùng allowlist cấu hình, trừ khi chủ động đặt `FINORA_DEV_LAN=1` cho môi trường development. Chỉ mở cổng 3000/8081 trên mạng tin cậy. PostgreSQL tiếp tục bind loopback; nếu đổi cổng hoặc thông tin PostgreSQL, đồng bộ `DATABASE_URL` với Compose và role trong volume hiện có.

Native dùng Expo SecureStore và plugin Expo của Better Auth, web dùng cookie HTTP-only. Dock ở bố cục điện thoại dùng CYL Liquid Glass trên iOS tương thích. Nếu binary cũ thiếu bridge thì giữ dock fallback (Callstack Clear trên iOS tương thích); iOS cũ và Android dùng Expo Blur, web dùng bề mặt thường. [Tích hợp dock iOS](docs/architecture/CYL-Dock.md). Android dùng `BlurTargetView`; thiết bị dưới API 31 nhận nền bán trong suốt thay cho blur nặng.

CYL và `@callstack/liquid-glass` là native module nên dùng development build, không dùng Expo Go trên iOS. Checkout đã từng bật pilot cần xem [hướng dẫn chuyển từ pilot](docs/architecture/CYL-Dock.md#chuyển-từ-nhánh-thử-cũ) trước khi pull/build. Để build và cài trực tiếp lên iPhone, bật Developer Mode, kết nối iPhone với Mac đã cài Xcode 26 trở lên, rồi chạy `pnpm --filter @finora/app run ios --device`. Xcode sẽ yêu cầu chọn iPhone và signing team nếu cần. Sau khi cài app Finora development build, chạy `pnpm dev` và mở server dev từ app đó. Phiên bản iOS dưới 26 vẫn dùng Expo Blur. Bản native standalone sử dụng scheme `finora://`. Trong một development build, iOS có thể yêu cầu quyền mạng cục bộ và Android có thể yêu cầu cấu hình HTTP debug cho host phát triển cụ thể. Bản phân phối dùng HTTPS. [Liquid Glass của Callstack](https://github.com/callstack/liquid-glass) · [Expo development build](https://docs.expo.dev/develop/development-builds/introduction/)

</details>

### Lệnh thường dùng

| Lệnh                                                  | Tác dụng                                                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `pnpm env:init`                                       | Tạo riêng các file môi trường còn thiếu                                                        |
| `pnpm infra:up` / `infra:status` / `infra:logs`       | Chạy, kiểm tra, theo dõi PostgreSQL và Mailpit                                                 |
| `pnpm infra:down`                                     | Dừng container và giữ named volume                                                             |
| `pnpm db:generate` / `db:migrate` / `db:seed`         | Sinh client, áp dụng migration đã commit, upsert dữ liệu mẫu                                   |
| `pnpm db:studio`                                      | Mở Prisma Studio trên máy                                                                      |
| `pnpm db:reset:local`                                 | Xóa dữ liệu của database phát triển trên loopback. Cần terminal tương tác và gõ `RESET FINORA` |
| `pnpm dev:app` / `pnpm dev:api`                       | Chạy từng ứng dụng qua Turbo                                                                   |
| `pnpm format` / `format:check` / `lint` / `typecheck` | Định dạng, kiểm tra mã và kiểu                                                                 |
| `pnpm test`                                           | Chạy Vitest, Jest và React Native Testing Library                                              |
| `pnpm build`                                          | Xuất Expo Web vào `apps/app/dist`, biên dịch API và package dùng chung                         |
| `pnpm test:e2e`                                       | Kiểm thử Playwright với PostgreSQL thật và các tài khoản tổng hợp mới                          |

Để chạy E2E từ bản build, hoàn thành setup và build, chạy `pnpm exec playwright install chromium`, rồi `pnpm test:e2e`. Bài test đọc PDF cần `pdftotext` trong `PATH` (Ubuntu/Debian: `sudo apt-get install poppler-utils`; macOS: `brew install poppler`). Kiểm tra bằng `pdftotext -v`. CI tự cài trình đọc này; OCR cho ảnh là tùy chọn riêng. Có thể dùng Chrome sẵn có bằng `FINORA_BROWSER_CHANNEL=chrome pnpm test:e2e`. Khi hai cổng trống, cấu hình Playwright tự khởi động API và máy chủ web tĩnh có hỗ trợ deep link. Khi đang phát triển, bộ test có thể dùng các tiến trình đã chạy trên cùng cổng. E2E ghi tài khoản và fixture tổng hợp vào **database phát triển**. CI dùng volume mới trên runner.

## Mã nguồn và tài liệu

| Thành phần | Công nghệ và nhiệm vụ                                                                                                                          |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/app` | Expo Router và React Native cho iOS, Android và web. Bản web có trang giới thiệu tại `/showcase`; app mặc định mở đăng nhập nếu chưa có phiên. |
| `apps/api` | NestJS, Better Auth và PostgreSQL; xử lý phiên, phân quyền, lưu trữ tài liệu riêng và luồng trả lời của Fin.                                   |
| `packages` | Hợp đồng Zod, bộ tính khoản vay, Prisma, API client, bản dịch và thư viện giao diện.                                                           |

**Triển khai:** Expo Web trên Vercel; repo có cấu hình tách NestJS sau Caddy trên EC2 và PostgreSQL trên Amazon RDS. Local dùng PostgreSQL 17 và Mailpit qua Compose. [Hướng dẫn triển khai](docs/architecture/DEPLOYMENT.md).

[![Sơ đồ triển khai FINORA trên Vercel, EC2 và Amazon RDS](docs/architecture/finora-architecture.png)](docs/architecture/finora-architecture.png)

Cấu hình mặc định `AI_PROVIDER=mock` chạy Fin cục bộ và không gọi nhà cung cấp AI. Nếu máy chủ cấu hình nhà cung cấp bên ngoài, Fin có thể gửi các trường tối thiểu cần thiết cho câu hỏi đủ điều kiện mà không mở hộp xác nhận riêng. [Kiến trúc Fin và ranh giới dữ liệu](docs/architecture/INTELLIGENCE.md).

Từ một phương án vay đã lưu, chọn **Xem dòng tiền tương lai** để so sánh dòng tiền, tiết kiệm và dư nợ trong các kịch bản giả định. Phí và điều khoản trả trước chưa biết luôn được đánh dấu. [Mô hình Digital Twin](docs/architecture/FINANCIAL_DIGITAL_TWIN.md) · [Báo cáo Phase 3](docs/PHASE3_FINANCIAL_DIGITAL_TWIN_REPORT.md).

**Đọc đề nghị vay** hỗ trợ PDF có văn bản, PDF quét và ảnh bằng OCR Việt/Anh cục bộ. Người dùng xem trích dẫn theo trang, sửa và xác nhận điều khoản trước khi tính mô phỏng. [Kiến trúc xử lý tài liệu](docs/architecture/DOCUMENT_INTELLIGENCE.md) · [Báo cáo Phase 4](docs/PHASE4_DOCUMENT_INTELLIGENCE_REPORT.md).

**Theo dõi trả nợ** phân biệt mô phỏng đã lưu, khoản dự định và khoản vay người dùng xác nhận. Sổ trả nợ hỗ trợ ghi nhận một phần, sửa có lịch sử, lập kế hoạch chuẩn bị theo dòng tiền và lời nhắc trong ứng dụng. Email chung chỉ gửi khi được cấu hình, email đã xác minh và người dùng bật tùy chọn. [Kiến trúc trả nợ](docs/architecture/REPAYMENT_TRACKING.md) · [Báo cáo Phase 5](docs/PHASE5_PROACTIVE_REPAYMENT_REPORT.md).

**Phase 6:** [Kiểm toán độc lập và quyết định release](docs/PHASE6_INDEPENDENT_AUDIT.md) · [Audit và rủi ro còn lại](docs/PHASE6_AUDIT.md) · [Đánh giá AI](docs/evaluation/README.md) · [Triển khai một máy chủ qua HTTPS](docs/architecture/DEPLOYMENT.md) · [Demo ba phút bằng dữ liệu tổng hợp](docs/DEMO_PHASE6.md). Cấu hình triển khai là tài liệu tham chiếu; chỉ coi là sẵn sàng công khai sau khi kiểm tra vận hành, sao lưu/khôi phục và thiết bị thật.

- **Kỹ thuật:** [Kiến trúc](docs/architecture/ARCHITECTURE.md) · [Cơ sở dữ liệu](docs/architecture/DATABASE.md) · [Công thức](docs/architecture/CALCULATIONS.md) · [Kết quả kiểm tra](docs/VERIFICATION.md)
- **Sản phẩm và thiết kế:** [Phạm vi MVP](docs/product/MVP_SCOPE.md) · [Thương hiệu](docs/design-system/BRAND_GUIDELINES.md) · [Bộ ảnh giao diện](docs/product-design/FINORA-UI-COHESION.md) · [Consumer Fintech 4.0](docs/design-system/FINORA_V4.md)
- **Đóng góp:** [Quy trình PR](CONTRIBUTING.md) · [GitHub Actions](https://github.com/teehihi/finora/actions/workflows/ci.yml) · [Hướng dẫn maintainer](docs/maintainers/GITHUB.md) · [Báo lỗi bảo mật](SECURITY.md) · [Giấy phép và tài sản](docs/maintainers/LICENSING.md)

### Ảnh đại diện

[<img src="docs/product-design/media/profile-avatar-preview-ios.png" width="300" alt="Màn xem trước khi đổi ảnh đại diện trên iOS">](docs/product-design/media/profile-avatar-preview-ios.png)

Ảnh do chính người dùng chọn và xác nhận, chỉ dùng để hiển thị trong hồ sơ của tài khoản đó. Demo dự thi nên dùng ảnh minh họa, không dùng ảnh cá nhân thật. Avatar đồng bộ theo tài khoản; local lưu ở API, môi trường triển khai có thể dùng bucket AWS S3 hoặc Cloudflare R2 riêng tư. [Màn hồ sơ và cấu hình lưu trữ](docs/product-design/FINORA-ACCOUNT-PROFILE.md#cấu-hình-lưu-trữ).

## Khai báo bài dự thi MoMo

- **Bộ nhận diện FINORA:** logo, lockup sáng/tối, biểu tượng ứng dụng và favicon được thiết kế mới riêng cho dự án. Các biến thể hiển thị trong app và trên web được triển khai từ bộ thiết kế gốc của FINORA. Xem [hướng dẫn nhận diện](docs/design-system/BRAND_GUIDELINES.md).
- **Tài sản có sẵn được dùng lại:** linh vật Fin, ảnh nền, font, branding Google Sign-In, dock CYL, nguồn công bố khoản vay và dữ liệu demo. Xem từng đường dẫn, nguồn và trạng thái quyền sử dụng trong [danh mục khai báo](docs/maintainers/MOMO_SUBMISSION_INVENTORY.md#tài-sản-có-sẵn-được-dùng-lại).
- **Thư viện mã nguồn mở:** Expo, React Native, Expo Router, NativeWind, NestJS, Better Auth, Prisma, PostgreSQL, Zod, Decimal.js, Poppler, Tesseract, Playwright và [các thư viện/giấy phép đi kèm](docs/maintainers/MOMO_SUBMISSION_INVENTORY.md#thư-viện-và-công-cụ-mã-nguồn-mở). Repo FINORA chưa cấp giấy phép mã nguồn mở cho toàn bộ project.
- **Công cụ AI đã dùng:** ChatGPT hỗ trợ lên luồng và yêu cầu; Codex hỗ trợ viết mã, sửa lỗi và kiểm thử; ImageGen tạo một số minh họa. Claude đã chạy thử với câu hỏi tổng hợp. Chạy cục bộ mặc định không cần LLM hoặc API key; cấu hình provider tùy môi trường. Xem [phần tách công cụ phát triển và AI trong app](docs/maintainers/MOMO_SUBMISSION_INVENTORY.md#ai-sử-dụng-ở-đâu). Lịch trả nợ là kết quả của bộ tính FINORA, không phải số do LLM tự điền.
