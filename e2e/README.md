# E2E — FitMatch Playwright Suite

Bộ kiểm thử Playwright của frontend gồm **project mặc định `chromium`** (dùng API giả, chạy độc lập không cần backend) và **project `live-setup`** (dựng dữ liệu nền qua API thật ở `a0-setup.spec.ts`).

## Chạy nhanh (project mặc định `chromium` — API giả)

Chỉ cần khởi động frontend trỏ `/api` (hoặc proxy mặc định):

```bash
cd frontend
NEXT_PUBLIC_API_BASE_URL=/api npm run dev -- -p 3100

# Terminal khác:
cd frontend
npm run e2e               # toàn bộ spec giả lập (bỏ qua a0-setup.spec.ts)
npm run e2e -- pt-schedule.spec.ts
npm run e2e:headed        # xem trình duyệt thao tác
```

## Chạy `live-setup` (backend thật + MariaDB)

Khi cần dựng dữ liệu nền (`e2e/.state.json`) lên một backend + schema test riêng (Flyway `V1 → V117`):

```bash
# 1. Backend cho test — schema RIÊNG, cổng RIÊNG, không đụng dev
cd backend
DB_URL="jdbc:mariadb://localhost:3306/fitmatch_e2e?createDatabaseIfNotExist=true" \
DB_USERNAME=root DB_PASSWORD=123456 \
SPRING_PROFILES_ACTIVE=local \
CASSO_WEBHOOK_SECRET=e2e-webhook-secret \
java -jar target/fitmatch-0.0.1-SNAPSHOT.jar --server.port=8090 \
  --app.ticket.session-completion-cron="0 * * * * *"

# 2. Frontend trỏ vào backend test
cd frontend
NEXT_PUBLIC_API_BASE_URL=http://localhost:8090/api npm run dev -- -p 3100

# 3. Chạy project live-setup
cd frontend
npx playwright test --project=live-setup
```

Schema `fitmatch_e2e` được Flyway tạo từ đầu (`V1 → V117`). Muốn chạy lại từ trạng thái sạch thì `drop database fitmatch_e2e` rồi khởi động lại backend.

## Tiện ích trong `e2e/fixtures/`

- `env.ts`: cấu hình URL, tài khoản seed, ngày theo múi giờ `Asia/Ho_Chi_Minh`.
- `api.ts`: gọi API trực tiếp bằng `fetch` cho setup và kiểm chứng trạng thái.
- `ui.ts`: thao tác đăng nhập/đăng xuất qua form thật và kiểm tra toast.
- `casso.ts`: ký webhook Casso (`HMAC-SHA512`) để mô phỏng giao dịch chuyển khoản thật (`HealthService.isPaymentSimulatorEnabled()` trả `false` cứng ở backend).
- `db.ts`: truy vấn/can thiệp DB giới hạn đúng 3 hàm sửa (`backdateSession`, `expirePaymentOrder`, `forceSettlementStatus`) và các hàm đối chiếu bất biến (như `duplicateSlotCount()` lọc theo `occupying_pt_id IS NOT NULL` theo `V97` + `V112`).

## Danh sách spec

### Project `chromium` (mặc định — API giả, chạy độc lập)

| Spec | Nội dung |
|---|---|
| `admin-payments-reconciliation.spec.ts` | Đối soát thanh toán Admin: lọc bất thường, `ApplyDialog`/`ResolveDialog` bắt buộc ghi chú, ẩn Link với `OVERPAID`/`DUPLICATE`/`LATE_ARRIVAL` |
| `auth-profile-guards.spec.ts` | Guard phân quyền `/profile/*` theo vai trò và kiểm tra form `EmergencyContactCard` |
| `checkout-layout.spec.ts` | Responsive modal thanh toán (320px–1440px), ngắt dòng tên gói/dịch vụ dài và mã tham chiếu dài |
| `customer-feedback-display.spec.ts` | Thông báo duyệt hồ sơ PT theo mô hình gym vs độc lập; hiển thị phụ phí PT trên `/packages` (`/api/marketplace/catalog`) |
| `customer-scheduling-feedback.spec.ts` | Đặt lịch, dời lịch/chi nhánh theo mốc 12h, chọn PT cho vé gói, đơn nghỉ/bận và lịch dạy PT |
| `group-class-customer.spec.ts` | Lọc lớp nhóm + chi nhánh trên `/packages`, checkout chỗ nhóm, đổi lớp nhóm thay thế và giới hạn `<12h` |
| `gym-group-ticket.spec.ts` | Gym lọc gói tập và tạo/hủy vé lớp nhóm, kiểm tra validate sức chứa/giá/giờ bắt đầu |
| `gym-pt-certificate-review.spec.ts` | Thông báo chứng chỉ chờ duyệt và luồng Gym duyệt/từ chối chứng chỉ PT |
| `gym-pt-validation.spec.ts` | Validation tạo/sửa PT và ngày chứng chỉ của Gym |
| `pt-schedule.spec.ts` | Lịch PT công khai trên `/trainers/11`, điều hướng tuần và quy đổi múi giờ Việt Nam |
| `review-moderation.spec.ts` | Kiểm duyệt đánh giá (Admin/Moderator ẩn, gỡ vĩnh viễn, khôi phục, xử lý/bỏ qua báo cáo; chặn Finance Admin) |
| `ticket-feedback.spec.ts` | Đánh giá buổi tập đã hoàn thành, addon thanh toán chờ đối soát, chọn chi nhánh sau dời lịch, ngày đo cơ thể theo giờ VN |

### Project `live-setup` (opt-in — yêu cầu backend 8090 & MariaDB)

| Spec | Nội dung |
|---|---|
| `a0-setup.spec.ts` | Dựng dữ liệu nền qua API: duyệt gym, chi nhánh, giờ mở cửa, PT, loại vé và ghi `e2e/.state.json` |
