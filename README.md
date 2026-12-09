# 📘 LinkedIn Job Crawler Extension

## 🚀 Chức năng chính

Tiện ích mở rộng (Extension) này cho phép bạn thu thập thông tin việc làm từ trang [LinkedIn Jobs](https://www.linkedin.com/jobs/) một cách tự động, trực tiếp hiển thị ngay trên giao diện người dùng và hỗ trợ lưu lại kết quả dưới dạng file CSV.

Hỗ trợ đầy đủ cả **giao diện LinkedIn Jobs mới (`/jobs/search-results/`)**, **giao diện Classic (`/jobs/search/*`)** và **trang địa điểm / công khai (`/jobs/jobs-in-*`)**.

## ✅ Các tính năng nổi bật

- **Tự động nhận diện giao diện LinkedIn** (giao diện mới 2026, Classic khi đã đăng nhập và chế độ Guest)
- **Tự động crawl nhiều trang kết quả tìm kiếm việc làm**
- **Tự động cuộn danh sách từng bước** để thu thập đủ toàn bộ job trên trang mà **không cần thu nhỏ trang xuống 25%**
- **Hiển thị dữ liệu trực tiếp trên giao diện trang LinkedIn**
- **Crawl đầy đủ các trường thông tin:**
  - `Company Name`
  - `Title Job`
  - `Link Job`
  - `Salary`
  - `Location`
  - `Type` (Full-time / Part-time / Remote / Hybrid / On-site...)
  - `Date` (Date Posted)
  - `Easy Apply` (Yes / No)
- **Tự động chuyển trang & tiếp tục crawl**
- **Hỗ trợ tiếp tục sau khi reload trang** (dữ liệu lưu tạm qua `localStorage`)
- **Giới hạn số trang crawl (người dùng nhập)**
- **Xuất file CSV chuẩn UTF-8 BOM** (mở bằng Excel không lỗi font) với định dạng: [số-job]jobs[ten-trang].csv

- Ví dụ: `25_jobs_jobs-in-british-columbia-linkedin.csv`

- **Nút “Xuất CSV”** để tải file bất cứ lúc nào (ngoài cơ chế tự động xuất khi hoàn tất)
- **Nút “Xóa”** để reset dữ liệu đã lưu
- **Nút “Dừng”** để tạm ngắt crawl giữa chừng
- **Nút “🔍 Copy Debug”** hỗ trợ trích xuất cấu trúc DOM để kiểm tra khi LinkedIn thay đổi giao diện
- **Giả lập hành vi người dùng** (cuộn và rê chuột tự nhiên để tránh bị chặn)

---

## 🛠 Hướng dẫn sử dụng

1. **Cài đặt Extension (nếu chưa cài):**

- Mở `chrome://extensions/` (hoặc `edge://extensions/`), bật **Developer mode**.
- Bấm **Load unpacked** và chọn thư mục chứa mã nguồn Extension (`manifest.json`, `content.js`, `styles.css`).

2. **Truy cập trang:**

- Truy cập trang danh sách việc làm trên LinkedIn (ví dụ: [https://www.linkedin.com/jobs/search](https://www.linkedin.com/jobs/search), `/jobs/search-results/` hoặc `/jobs/jobs-in-british-columbia`).
- Nhập từ khóa tìm kiếm và bộ lọc mong muốn.

3. **Hiển thị giao diện crawler:**

- Một nút nhỏ xuất hiện góc phải trên cùng: `🧰 Mở Tool Crawl`
- Click vào để mở bảng điều khiển.

4. **Thiết lập thông số:**

- Nhập **Số trang / đợt tối đa** cần crawl.
- Nhấn **Bắt đầu** để bắt đầu thu thập dữ liệu.

5. **Khi crawl hoàn tất:**

- Tự động xuất file CSV.
- Có thể nhấn **Xuất CSV** để tải thủ công, **Xóa** để reset dữ liệu hoặc **Dừng** để tạm ngưng.

---

## 📂 Cấu trúc dữ liệu CSV

| Company Name | Title Job | Link Job | Salary | Location | Type | Date | Easy Apply |
| ------------ | --------- | -------- | ------ | -------- | ---- | ---- | ---------- |
| ...          | ...       | ...      | ...    | ...      | ...  | ...  | Yes / No   |

---

## 📌 Lưu ý

- Nên sử dụng tài khoản thật đã đăng nhập LinkedIn để tránh bị chặn/captcha.
- Không nên để tool chạy quá nhanh hoặc crawl quá nhiều trong thời gian ngắn.
- Đã hỗ trợ resume sau reload, nhưng nếu bạn xóa `localStorage` hoặc bấm nút **Xóa** thì dữ liệu sẽ mất.
- Chỉ chạy tool khi đang ở **trang danh sách kết quả tìm kiếm** (`/jobs/search-results/`, `/jobs/search/*` hoặc `/jobs/jobs-in-*`), không chạy khi đang mở riêng trang chi tiết 1 job (`/jobs/view/*`).
- Không cần thu nhỏ trình duyệt xuống 25%; giữ zoom ở mức bình thường (100%) tool vẫn tự cuộn và đọc chính xác.

---

## 🧑‍💻 Kỹ thuật sử dụng

- Chrome Extension **Manifest V3** với JavaScript thuần (`content.js`) và CSS tách riêng (`styles.css`) inject vào DOM
- DOM crawling thích ứng giao diện mới (xử lý thẻ `display: contents`, lazy-load, đồng bộ khung chi tiết) với delay ngẫu nhiên
- Simulate scroll và mousemove
- CSV export bằng `Blob` (kèm UTF-8 BOM `\uFEFF`)
- Hiển thị bảng dữ liệu bằng HTML Table trực tiếp trong trang, không cần popup phức tạp

---

## 📧 Liên hệ

Mọi vấn đề hoặc yêu cầu mở rộng thêm tính năng, bạn có thể liên hệ [huuduongle2002@gmail.com](huuduongle2002@gmail.com).

Chúc bạn tìm được công việc tốt! 🚀
