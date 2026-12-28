# Sổ Tay Số — Sổ Thu Chi & Công Việc Nhà Chùa

Ứng dụng web quản lý thu chi cúng dường, chi tiêu sinh hoạt và công việc nhà chùa có hỗ trợ nhắc hẹn trên điện thoại và máy tính.

- **Giao diện đơn giản:** Chữ rõ ràng, dễ thao tác trên cả điện thoại (có thanh điều hướng phía dưới) và máy tính.
- **Đăng nhập gọn nhẹ:** Chỉ có 1 người quản lý, lần đầu mở trang sẽ đặt mật khẩu (tối thiểu 6 ký tự), những lần sau chỉ cần nhập mật khẩu để vào sổ.
- **Thông báo nhắc hẹn (PWA):** Có thể cài ra màn hình chính Android / iPhone để mở như ứng dụng và nhận thông báo nhắc việc, nhắc ghi sổ mỗi tối.
- **Lưu trữ linh hoạt:**
  - Khi chưa khai báo cơ sở dữ liệu trong `.env`: tự động lưu tạm vào tệp `data/store.json`.
  - Khi đã khai báo `DB_HOST`, `DB_USER`, `DB_NAME` trong `.env`: tự động kết nối trực tiếp **MySQL / MariaDB** trên CloudPanel.

---

## 1. Tạo website Node.js trên CloudPanel

1. Đăng nhập vào bảng điều khiển **CloudPanel**.
2. Vào **Sites** → bấm **Add Site** → chọn **Create a Node.js Site**.
3. Điền thông tin:
   - **Domain Name:** Tên miền của bạn (ví dụ: `sochua.tenmien.com`).
   - **Node.js Version:** Chọn **Node.js 22 LTS** (khuyến nghị).
   - **App Port:** `3000`.
   - **Site User:** Giữ mặc định hoặc đặt tên dễ nhớ (ví dụ: `sotayso`).
4. Bấm **Create** để khởi tạo website.

> Sau khi tạo xong, CloudPanel đã tự động cấu hình Reverse Proxy trỏ tên miền về cổng `3000`.

---

## 2. Tạo cơ sở dữ liệu MySQL / MariaDB trên CloudPanel

1. Trong CloudPanel, mở website vừa tạo → chọn tab **Databases**.
2. Bấm **Add Database**.
3. Điền thông tin và **ghi lại để dán vào tệp `.env`**:
   - **Database Name:** Ví dụ `sotayso_db`.
   - **Database User Name:** Ví dụ `sotayso_user`.
   - **Database User Password:** Tạo mật khẩu mạnh và lưu lại.
4. Bấm **Add Database**.

> **Tùy chọn import bảng thủ công:** Trong tab **Databases**, bấm **Manage** (mở phpMyAdmin) → chọn database vừa tạo → tab **Import** → chọn tệp `database/schema.sql` trong mã nguồn và bấm **Go**.  
> *(Nếu bỏ qua bước import này, ứng dụng vẫn tự động tạo đầy đủ bảng và danh mục thu chi mặc định ở lần kết nối đầu tiên.)*

---

## 3. Lấy mã nguồn từ Git về VPS CloudPanel

Kết nối SSH vào VPS bằng tài khoản **Site User** (hoặc đăng nhập root rồi chuyển sang user của site):

```bash
ssh sotayso@IP_MAY_CHU_CUA_BAN
```

Di chuyển vào thư mục website (thay `sochua.tenmien.com` bằng tên miền thật của bạn):

```bash
cd ~/htdocs/sochua.tenmien.com
```

Nếu thư mục đang có sẵn tệp mặc định, xóa sạch rồi tải mã nguồn từ Git về:

```bash
rm -rf * .[!.]*
git clone https://github.com/TEN_TAI_KHOAN/TEN_REPO.git .
```

> **Nếu kho Git là Private (riêng tư):** Tạo **Personal Access Token** trên GitHub (quyền đọc repo) và dùng khi được hỏi mật khẩu, hoặc thêm SSH Deploy Key trên GitHub cho VPS.

---

## 4. Tạo tệp `.env` kết nối cơ sở dữ liệu

Tại thư mục dự án (`~/htdocs/sochua.tenmien.com`), sao chép tệp mẫu:

```bash
cp .env.example .env
nano .env
```

Điền đúng thông tin cơ sở dữ liệu vừa tạo ở **Bước 2**:

```env
PORT=3000
NODE_ENV=production

# Kết nối MySQL / MariaDB trên CloudPanel
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=sotayso_user
DB_PASSWORD=mat_khau_database_vua_tao
DB_NAME=sotayso_db

# Tùy chọn: đặt sẵn mật khẩu đăng nhập cố định cho trang quản lý
# Nếu để trống, lần đầu mở web bạn sẽ tự đặt mật khẩu ngay trên giao diện.
ADMIN_PASSWORD=

# Tùy chọn: khóa bí mật ký phiên đăng nhập (nên đặt chuỗi ngẫu nhiên dài >= 32 ký tự)
SESSION_SECRET=
```

Lưu tệp trong `nano`: nhấn **`Ctrl + O`** → **`Enter`** → **`Ctrl + X`**.

> **Tạo nhanh chuỗi `SESSION_SECRET` an toàn (không bắt buộc nhưng khuyến nghị):**
> ```bash
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```

---

## 5. Cài đặt thư viện, build và chạy ứng dụng

Cài đầy đủ thư viện (chạy `npm install`, không thêm cờ `--omit=dev` vì ứng dụng dùng `vite` để build và `tsx` để chạy `server.ts`):

```bash
npm install
npm run build
```

### Chạy nền ổn định bằng PM2 (khuyến nghị)

Nếu VPS chưa cài PM2:

```bash
npm install -g pm2
```

Khởi động ứng dụng:

```bash
NODE_ENV=production pm2 start "npm run start" --name sotayso
pm2 save
pm2 startup
```

*(Chạy thêm dòng lệnh mà `pm2 startup` in ra nếu muốn ứng dụng tự chạy lại mỗi khi khởi động lại VPS.)*

Kiểm tra trạng thái và log:

```bash
pm2 status
pm2 logs sotayso
```

---

## 6. Bật SSL (HTTPS) để dùng thông báo trên điện thoại

Thông báo đẩy và cài đặt ứng dụng lên màn hình chính (Android Chrome / iPhone Safari) **bắt buộc chạy qua HTTPS**.

1. Trong CloudPanel, mở website → chọn tab **SSL/TLS**.
2. Bấm **Actions** → chọn **New Let's Encrypt Certificate** → bấm **Create and Install**.
3. Truy cập `https://sochua.tenmien.com` → đặt mật khẩu lần đầu (nếu chưa cấu hình `ADMIN_PASSWORD`) → vào mục **Thông báo** → bấm **Bật nhắc trên máy**.

---

## 7. Cập nhật mã nguồn mới từ Git về sau

Mỗi khi có bản cập nhật mới trên Git, chỉ cần chạy:

```bash
cd ~/htdocs/sochua.tenmien.com
git pull origin main
npm install
npm run build
pm2 restart sotayso
```

*(Nếu nhánh mặc định của repo là `master`, thay `main` bằng `master`.)*

---

## 8. Một số lưu ý nhanh

- **Chuyển từ dữ liệu tạm JSON sang MySQL/MariaDB:** Tệp `data/store.json` chỉ dùng khi `DB_HOST` để trống. Khi đã điền đầy đủ `DB_HOST`, `DB_USER`, `DB_NAME` và khởi động lại, hệ thống sẽ đọc/ghi hoàn toàn vào MySQL/MariaDB.
- **Không tải tệp `.env` hoặc `data/store.json` lên Git:** Cả hai tệp này đã được chặn sẵn trong `.gitignore` để tránh lộ mật khẩu và dữ liệu.
- **Quên mật khẩu đăng nhập:**
  - Nếu đang dùng `ADMIN_PASSWORD` trong `.env`: sửa lại giá trị trong `.env` rồi chạy `pm2 restart sotayso`.
  - Nếu đặt mật khẩu qua giao diện lần đầu: xóa dòng trong bảng `admin_users` trên phpMyAdmin (hoặc xóa khóa `adminUser` trong `data/store.json`), sau đó tải lại trang để đặt mật khẩu mới.
- **Kiểm tra lỗi kết nối MySQL:** Đảm bảo `DB_HOST=127.0.0.1`, đúng tên database/user/password vừa tạo trong tab **Databases** của CloudPanel và dịch vụ MySQL/MariaDB đang chạy.
