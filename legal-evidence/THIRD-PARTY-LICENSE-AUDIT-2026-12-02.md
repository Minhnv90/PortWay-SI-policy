# Rà soát thư viện và tài sản bên thứ ba — PORTWAY SI — 02/12/2026

## Snapshot
- Repo: https://github.com/Minhnv90/PortWay-SI-policy
- Mã nguồn đóng băng tham chiếu: `freeze/2026-12-02-portway-pr18` → `8a51964a9fc19d8e292182a4b1ea8086a384df4b`
- PR #18 frontend manifest: `frontend/package.json` blob `23dbdddc95a89547b675c21378fded988e911c3b`
- Lockfile: `frontend/pnpm-lock.yaml` blob `a922e62a6bd7bedc53cc82c341842c30f6641acf`
- Chưa tìm thấy manifest/lockfile ở repo root; frontend có pnpm lockfile v9.
- Chưa tìm thấy LICENSE hoặc NOTICE ở root trong snapshot đã kiểm tra.

## Thư viện trực tiếp nhìn thấy trong manifest
Next.js 15.5.12; React/React DOM 19; Vercel AI SDK `ai` 7.0.177; Radix UI packages; lucide-react 0.454.0; Recharts 2.15.4; date-fns 4.1.0; Embla Carousel; Geist; React Hook Form; Zod; Tailwind CSS/PostCSS; clsx; cmdk; sonner; vaul; react-day-picker; react-resizable-panels; autoprefixer; TypeScript và các type packages.
Danh sách phiên bản chi tiết và integrity metadata nằm trong lockfile.

## Đánh giá sơ bộ — chưa phải xác nhận giấy phép
- Nhiều package phổ biến trong danh sách thường được phân phối theo MIT, ISC hoặc giấy phép permissive khác; không được suy ra giấy phép chính xác chỉ từ tên package.
- Lockfile pnpm không thay thế văn bản LICENSE/NOTICE của từng package và không tự chứng minh đã tuân thủ nghĩa vụ attribution.
- Cần tạo SBOM SPDX/CycloneDX từ đúng snapshot cài đặt, truy xuất license expression và license files cho toàn bộ dependency trực tiếp + bắc cầu, bao gồm package có license dual/exception.
- Cần rà soát các asset trong `frontend/public`, font, logo/icon, ảnh, template và nội dung từ bên thứ ba; xác định nguồn, tác giả, license, điều kiện attribution và quyền sử dụng thương mại.
- Pi SDK được tải từ `https://sdk.minepi.com/pi-sdk.js`; cần lưu điều khoản/Developer Agreement đang áp dụng và xác nhận phạm vi sử dụng thương mại/branding.
- Không có package license checker output hoặc SBOM được xác minh trong snapshot hiện tại.

## Kết luận
`BLOCKED` — chưa thể ký xác nhận quyền sử dụng đầy đủ đối với toàn bộ thư viện/asset bên thứ ba. Không nên nộp hồ sơ với tuyên bố “100% mã/asset tự tạo” hoặc “đã kiểm tra toàn bộ license”.

## Việc cần hoàn tất
1. Chạy cài đặt lockfile sạch từ snapshot, tạo SBOM SPDX/CycloneDX và báo cáo license toàn bộ dependency.
2. Lưu bản license text/NOTICE tương ứng; rà soát copyleft, attribution, font/asset và điều khoản SDK.
3. Lập bảng asset riêng cho `frontend/public`, `frontend-source.zip` và hình ảnh/biểu trưng.
4. Thêm LICENSE của chính dự án sau khi chủ dự án chốt mô hình cấp phép; không tự chọn license thay chủ dự án.
