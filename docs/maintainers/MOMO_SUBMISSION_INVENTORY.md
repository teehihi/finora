# FINORA · Danh mục khai báo bài dự thi MoMo

Danh mục này phân biệt **tài nguyên dùng trong app**, **tài liệu minh họa** và
**công cụ hỗ trợ phát triển**. Đối chiếu với mã nguồn ở `cdcda21`; không mặc định
mọi file trong repo có cùng quyền sử dụng.

## Bộ nhận diện được tạo mới

Bộ nhận diện FINORA được thiết kế mới riêng cho dự án, gồm logo, lockup sáng/tối,
biểu tượng ứng dụng và favicon. Các biến thể hiển thị trong app và trên web được
triển khai từ bộ thiết kế gốc của FINORA. Xem [hướng dẫn nhận diện](../design-system/BRAND_GUIDELINES.md),
[tài sản nhận diện](../../apps/app/assets/brand/) và [biểu tượng web](../../apps/app/public/icons/).

## Tài sản có sẵn được dùng lại

| Tài sản                                        | Nơi sử dụng / nguồn                                                                                                                                                                       | Ghi chú quyền sử dụng                                                                                                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Linh vật Fin và các biến thể onboarding        | `fin-assistant.png`, `fin-login.png`, `fin-verification.png` trong [assets/brand](../../apps/app/assets/brand/). Tài sản hiện có của project.                                             | Có [ghi nhận ImageGen cho phần hình minh họa xác thực](../design-system/AUTH_VISUAL_QA.md); không suy ra công cụ/giấy phép cho mọi biến thể chỉ từ cùng thư mục. |
| Hình nền cảnh quan và màn tài liệu             | Năm file [workspace](../../apps/app/assets/scenes/workspace/) cho Khám phá, Khoản vay, Hồ sơ, Đọc giấy tờ, Bản đồ dòng tiền. [Nguồn và prompt](../product-design/FINORA-UI-COHESION.md).  | Minh họa tạo bằng OpenAI ImageGen, không phải ảnh tư liệu hay ảnh chụp địa điểm.                                                                                 |
| Các ảnh nền/bìa có sẵn                         | `home-saigon.jpg`, `profile-cover.png`, `ho-guom.png`, ảnh chia sẻ `finora-social.jpg`, và `paper-boat.jpg` trong [assets](../../apps/app/assets/) hoặc [public](../../apps/app/public/). | Chưa đối chiếu được xuất xứ từng ảnh. Giữ riêng với nhóm đã xác nhận ImageGen; không gắn CC0, không cấp quyền phát hành lại.                                     |
| Font Geist, Instrument Serif và Source Serif 4 | [Các thông báo giấy phép font](../../apps/app/assets/fonts/licenses/).                                                                                                                    | SIL Open Font License 1.1.                                                                                                                                       |
| Google Sans và dấu hiệu Google Sign-In         | [Hồ sơ tài sản xác thực](../../apps/app/src/features/auth/assets/README.md).                                                                                                              | Theo điều khoản font và hướng dẫn thương hiệu tương ứng; không phải tài sản của FINORA.                                                                          |
| Module dock CYL và hiệu ứng dự phòng           | [Thông báo giấy phép CYL](../../apps/app/modules/finora-cyl-dock/ios/CYL-LICENSE.txt), [tài liệu tích hợp](../architecture/CYL-Dock.md).                                                  | Giữ notice CYL; Callstack Liquid Glass và Expo Blur là thư viện riêng.                                                                                           |
| Dữ liệu tham khảo và dữ liệu demo              | [Nguồn công bố khoản vay](../architecture/LOAN_CATALOG.md), [fixture kiểm thử tổng hợp](../evaluation/README.md).                                                                         | Nguồn công bố chỉ để tham khảo. Không dùng hồ sơ, sao kê, email hay hợp đồng thật trong tài liệu demo.                                                           |

Các ảnh giao diện trong README ghi rõ nền tảng ghi hình. Ảnh ghi từ bản chạy
trình duyệt ở viewport điện thoại không phải ảnh chụp app iOS native.

## Thư viện và công cụ mã nguồn mở

Các license bên dưới được đối chiếu với khai báo package ở phiên bản khóa trong
[pnpm-lock.yaml](../../pnpm-lock.yaml), không phải giấy phép cho cả FINORA.

| Nhóm                      | Thư viện / công cụ và giấy phép                                                                                                                                                                                                         |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App đa nền tảng           | Expo, Expo Router, React, React Native, React Native Web (MIT).                                                                                                                                                                         |
| UI, điều hướng và dữ liệu | NativeWind, Tailwind CSS, React Native SVG, TanStack Query, React Hook Form, Zustand, Morphicons và Callstack Liquid Glass (MIT); Lucide / Lucide React Native (ISC; [icon dẫn xuất từ Feather dùng MIT](https://lucide.dev/license/)). |
| API và dữ liệu            | NestJS, Better Auth, Zod, Decimal.js (MIT); Prisma và Prisma Client (Apache-2.0); PostgreSQL (PostgreSQL License).                                                                                                                      |
| Đọc tài liệu              | Sharp (Apache-2.0), Tesseract OCR (Apache-2.0), Poppler (GPL-2.0-or-later; công cụ `pdftotext`/`pdftoppm` được cài riêng trong môi trường chạy phù hợp).                                                                                |
| Email và lưu trữ          | Nodemailer (MIT-0), AWS SDK for JavaScript (`@aws-sdk/client-s3`, Apache-2.0), Mailpit cho local (MIT).                                                                                                                                 |
| Kiểm thử và build         | TypeScript (Apache-2.0), pnpm, Turborepo, Vitest, Jest, React Native Testing Library (MIT); Playwright (Apache-2.0).                                                                                                                    |

Xem [tình trạng giấy phép của project](LICENSING.md). FINORA chưa công bố giấy
phép mã nguồn toàn repo; tài nguyên của bên thứ ba vẫn theo giấy phép riêng.

## AI sử dụng ở đâu

| Công cụ / chế độ                     | Đã dùng để làm gì                                                         | Phạm vi xác nhận                                                                                                                      |
| ------------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| OpenAI Codex                         | Hỗ trợ phát triển, rà mã, sửa lỗi và viết/chạy kiểm thử.                  | Công cụ phát triển, không phải dịch vụ nằm trong app.                                                                                 |
| ChatGPT                              | Thảo luận luồng sản phẩm, phản biện giao diện và soạn yêu cầu triển khai. | Công cụ hỗ trợ thiết kế/phát triển, không phải trợ lý runtime.                                                                        |
| OpenAI ImageGen                      | Tạo một số ảnh minh họa phục vụ xác thực và các màn chức năng.            | Có [ghi chú xác thực](../design-system/AUTH_VISUAL_QA.md) và [hồ sơ hình minh họa](../product-design/FINORA-UI-COHESION.md).          |
| Fin, chế độ `AI_PROVIDER=mock`       | Luồng chạy cục bộ, tính toán và trả lời có cấu trúc từ dữ liệu demo.      | Mặc định khi cài mới; không cần chìa khóa API, không gửi yêu cầu đến LLM.                                                             |
| Anthropic Claude, adapter Messages   | Thử nghiệm phát triển khả năng diễn giải với các câu hỏi vay tổng hợp.    | Có [bằng chứng kiểm thử trước đây](../PHASE1_LIVE_AI_AGENT_REPORT.md); không suy ra provider đang hoạt động trên bản deploy hiện tại. |
| OpenAI-compatible, adapter Responses | Tích hợp tùy chọn phía máy chủ với kiểm thử transport mô phỏng.           | [Hướng dẫn cấu hình](../architecture/OPENAI_PROVIDER.md); không khai là đã dùng inference live nếu chưa kiểm thử.                     |

Danh sách trên chỉ ghi các mục đã xác nhận. Tên nhánh/PR không đủ để xác nhận
một công cụ đã trực tiếp chạy. Các công cụ tài trợ, nhà cung cấp từng khảo sát
và mô hình runtime hiện tại không được tự động tính là đã dùng. API giữ khóa
nhà cung cấp phía máy chủ và không đưa hồ sơ tài chính đầy đủ, tài liệu gốc
hay câu chat nguyên văn vào đầu vào của nhà cung cấp ngoài.
