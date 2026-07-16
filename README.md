# 🏭 Hệ thống KPI — Nhà máy Mỹ phẩm

Phần mềm web quản trị bộ chỉ số KPI cho nhà máy mỹ phẩm (~200 người dùng), phân quyền theo tài khoản, nhập/xem online trên máy tính & điện thoại.

## ✨ Tính năng

- **Đăng nhập & phiên bảo mật** (mật khẩu băm scrypt, cookie HttpOnly)
- **Dashboard** 17 KPI phân theo 3 tôn chỉ: 🧪 Chất lượng · ⚖️ Pháp lý · ⚙️ Hiệu quả
  - Thẻ KPI có màu badge theo ngưỡng (✓ Đạt / ⚠ Ngưỡng đỏ)
  - Biểu đồ xu hướng 6 KPI ⭐ trọng yếu (Chart.js)
- **Nhập liệu theo tuần** — form bảng, lưu là lên dashboard ngay (không cần duyệt)
- **Quản trị tài khoản** — Admin phân quyền linh hoạt từng account: Xem · Nhập · Sửa · Admin + phạm vi bộ phận
- **Tần suất nhập tuỳ chỉnh** — Admin đặt mỗi KPI nhập theo **Tuần / Tháng / Năm**; trang Nhập liệu tự nhóm & đổi bộ chọn kỳ tương ứng
- **CRUD Tôn chỉ & Chỉ số** — Admin thêm/sửa/xoá tôn chỉ (icon, màu) và chỉ số KPI (tên, đơn vị, chỉ tiêu, ngưỡng, tỷ lệ)
- **Số liệu đo lường / Tổng → Tỷ lệ tự tính**; cộng dồn Tuần → Tháng → Năm
- **Tạo hàng loạt 700 tài khoản** SA001–SA700 (mật khẩu songan001–songan700) chỉ 1 nút
- **Dashboard trực quan** — thanh tiến độ màu, thẻ KPI đổi màu khi báo động, responsive mobile
- **Báo động** — banner đỏ liệt kê các chỉ số không đạt ngưỡng
- **Responsive** — dùng tốt trên điện thoại (tổ trưởng nhập tại xưởng) và máy tính

## 🚀 Chạy thử (local)

```bash
cd kpi-app
node server.js
```

Mở trình duyệt: **http://localhost:3000**

> Không cần `npm install` — app dùng zero-dependency (chỉ module lõi Node.js). Chỉ Chart.js load qua CDN.

### Tài khoản demo

| Tài khoản | Mật khẩu | Vai trò | Quyền |
|---|---|---|---|
| `admin` | admin123 | Quản trị hệ thống | Xem · Nhập · Sửa · Admin |
| `bgd` | bgd123 | Ban Giám đốc | Chỉ Xem (toàn nhà máy) |
| `tp.qa` | tp123 | Trưởng phòng QA | Xem · Nhập · Sửa |
| `to.sx` | to123 | Tổ trưởng SX | Xem · Nhập |
| `nv.sx` | nv123 | Nhân viên SX | Xem · Nhập |

### Nạp dữ liệu demo (tuỳ chọn)

```bash
node seed-demo.js   # tạo 48 giá trị mẫu qua 4 tuần cho dashboard có xu hướng
```

## 📁 Cấu trúc

```
kpi-app/
├── server.js          # HTTP server + API + auth + JSON store
├── seed-demo.js       # nạp dữ liệu mẫu
├── data/
│   ├── kpi-seed.js    # định nghĩa 17 KPI (tên, đơn vị, ngưỡng, tôn chỉ)
│   └── db.json        # dữ liệu (tự tạo khi chạy lần đầu)
└── public/
    ├── index.html     # shell SPA
    ├── style.css      # giao diện
    └── app.js         # logic frontend (dashboard/nhập/admin)
```

## 🔌 API tóm tắt

| Method | Path | Mô tả |
|---|---|---|
| POST | `/api/login` | Đăng nhập |
| POST | `/api/logout` | Đăng xuất |
| GET | `/api/me` | Thông tin user hiện tại |
| GET | `/api/kpis` | Danh sách 17 KPI |
| GET | `/api/values` | Lấy giá trị đã nhập |
| POST | `/api/values` | Nhập/sửa giá trị (cần quyền input/edit) |
| GET/POST/DELETE | `/api/users` | Quản lý tài khoản (chỉ admin) |

## ☁️ Đưa lên Cloud (production)

Prototype này chạy local. Để triển khai thật cho 200 người:

1. **Máy chủ:** thuê VPS (DigitalOcean/AWS/Vultr) hoặc dịch vụ Node (Render, Railway, Fly.io)
2. **Tên miền + HTTPS:** trỏ domain, cài SSL (Let's Encrypt / Cloudflare)
3. **Cơ sở dữ liệu:** nâng từ JSON file → **PostgreSQL** (chịu tải nhiều người ghi đồng thời)
4. **Cứng hoá bảo mật:** thêm rate-limit, đổi secret, khoá tài khoản mặc định, bật audit log
5. **Sao lưu:** lịch backup DB hàng ngày

## 🛣️ Hướng phát triển tiếp

- Xuất báo cáo PDF/Excel tự động theo tháng
- Cảnh báo email/Zalo khi KPI vượt ngưỡng đỏ
- Nhập theo ca/ngày (hiện theo tuần) cho chỉ số sản xuất
- Màn hình TV dashboard toàn màn hình cho xưởng
- Lịch sử chỉnh sửa (audit trail) từng giá trị

---
*Prototype xây bằng Node.js thuần — kiểm chứng: login, 17 KPI, nhập liệu, phân quyền (BGĐ chỉ xem bị chặn nhập/admin), dashboard + biểu đồ xu hướng.*
