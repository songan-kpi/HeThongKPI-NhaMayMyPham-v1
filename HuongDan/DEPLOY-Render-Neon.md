# 🌐 Đưa app KPI lên mạng MIỄN PHÍ (Render + Neon)

App sẽ chạy 24/7 trên Internet, có link `https://...`, dữ liệu lưu Postgres (Neon) — **không bao giờ mất**.

Tổng thời gian: ~20 phút. Không cần thẻ tín dụng.

---

## BƯỚC 1 — Tạo database miễn phí (Neon)

1. Vào **https://neon.tech** → **Sign up** (đăng nhập bằng Google/GitHub cho nhanh).
2. Bấm **Create project** → đặt tên `kpi-nhamay` → chọn region gần nhất (Singapore) → **Create**.
3. Sau khi tạo xong, tìm mục **Connection string** (hoặc "Connect").
4. **Copy** chuỗi kết nối — dạng:
   ```
   postgresql://user:password@ep-xxxx.ap-southeast-1.aws.neon.tech/dbname?sslmode=require
   ```
   👉 Lưu tạm chuỗi này (dán vào Notepad), lát nữa cần.

---

## BƯỚC 2 — Đưa code lên GitHub

> App cần nằm trên GitHub để Render lấy về. Nếu chưa có tài khoản GitHub, tạo tại **https://github.com** (miễn phí).

### Cách A — Dùng GitHub Desktop (dễ nhất, không cần lệnh)
1. Tải **GitHub Desktop**: https://desktop.github.com → cài + đăng nhập.
2. **File → Add local repository** → chọn thư mục `D:\0. AI\HeThongKPI-NhaMayMyPham-v1`.
3. Nó báo "chưa phải repository" → bấm **create a repository** → **Create repository**.
4. Bấm **Publish repository** → **bỏ tick** "Keep this code private" nếu muốn công khai (hoặc để private cũng được) → **Publish**.

### Cách B — Dùng lệnh (nếu anh quen Git)
```bash
cd "D:\0. AI\HeThongKPI-NhaMayMyPham-v1"
git init
git add .
git commit -m "KPI app"
# tạo repo trống trên github.com rồi:
git remote add origin https://github.com/<tên-anh>/kpi-nhamay.git
git push -u origin main
```

---

## BƯỚC 3 — Deploy lên Render

1. Vào **https://render.com** → **Get Started** → đăng nhập bằng **GitHub**.
2. Bấm **New +** (góc trên phải) → **Web Service**.
3. Chọn repository `kpi-nhamay` vừa đẩy lên → **Connect**.
4. Điền cấu hình:
   | Ô | Điền |
   |---|---|
   | **Name** | `kpi-nhamay` (sẽ thành link `kpi-nhamay.onrender.com`) |
   | **Region** | Singapore |
   | **Branch** | `main` |
   | **Build Command** | `npm install` |
   | **Start Command** | `npm start` |
   | **Instance Type** | **Free** |
5. Kéo xuống mục **Environment Variables** → **Add Environment Variable**:
   - **Key:** `DATABASE_URL`
   - **Value:** dán chuỗi kết nối Neon đã copy ở Bước 1
6. Bấm **Create Web Service**.
7. Chờ ~2–3 phút. Khi thấy dòng log `KPI app chạy tại ... storage: Postgres` là **XONG**.
8. Link app hiện ở đầu trang: **https://kpi-nhamay.onrender.com** → gửi cho nhân viên.

---

## ĐĂNG NHẬP LẦN ĐẦU

- Vào link → đăng nhập **admin / admin123** → **đổi mật khẩu admin ngay**.
- Vào ⚙️ Quản trị → nút **👥 Tạo 200 TK** để tạo tài khoản nhân viên (SA001–SA200 / songan001–songan200).

---

## BƯỚC 4 — Chống app "ngủ" bằng UptimeRobot (miễn phí)

Bản Render Free ngủ sau 15 phút không ai dùng. Cho UptimeRobot gọi link app mỗi 5 phút → app tưởng luôn có người → **không ngủ**.

1. Đăng ký **https://uptimerobot.com** → **Register** (miễn phí, cho tới 50 monitor).
2. Vào Dashboard → **+ Add New Monitor**.
3. Điền:
   | Ô | Chọn / điền |
   |---|---|
   | **Monitor Type** | HTTP(s) |
   | **Friendly Name** | `KPI app` |
   | **URL** | `https://kpi-nhamay.onrender.com` (link Render của anh) |
   | **Monitoring Interval** | 5 minutes |
4. Bấm **Create Monitor**. Xong — app sẽ không ngủ nữa.

> Mẹo: UptimeRobot cũng gửi email báo nếu app bị sập → tiện theo dõi luôn.

---

## LƯU Ý QUAN TRỌNG

- **App ngủ sau 15 phút** — đã xử lý ở BƯỚC 4 (UptimeRobot ping mỗi 5 phút → không ngủ). Nếu bỏ qua bước 4, lần mở đầu sau khi ngủ chờ ~30 giây.
- **Dữ liệu an toàn:** vì dùng Neon Postgres, deploy lại code KHÔNG mất dữ liệu.
- **Cập nhật app sau này:** chỉ cần push code mới lên GitHub → Render tự deploy lại.
- **Sao lưu:** Neon có bản backup tự động; thỉnh thoảng vào Neon → Export cho chắc.

---

## CHẠY LOCAL (trên máy anh) — vẫn như cũ

Không đặt biến `DATABASE_URL` thì app tự dùng file `data/db.json` như trước:
```bash
node server.js
```
Mở http://localhost:3000
