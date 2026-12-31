# fake-imasage
fake-imasage (Messages Studio) là ứng dụng web tĩnh thuần HTML, CSS và JavaScript chạy hoàn toàn trong trình duyệt để dựng và tùy chỉnh hội thoại kiểu iPhone, không cần backend Node.js hay VPS khi vận hành.

## Triển khai trên GitHub Pages

Repository đã được cấu hình sẵn workflow tại `.github/workflows/deploy.yml` để xuất bản trực tiếp thư mục `public/` (hỗ trợ URL dạng `https://<username>.github.io/fake-imasage/`):

1. Mở **Settings → Pages** trên repository GitHub.
2. Tại mục **Build and deployment → Source**, chọn **GitHub Actions**.
3. Đẩy code lên nhánh `main` (hoặc vào **Actions → Deploy fake-imasage to GitHub Pages → Run workflow**) để triển khai.

## Xem trước cục bộ (tùy chọn)

Không yêu cầu Node.js để chạy ứng dụng; có thể phục vụ trực tiếp thư mục `public/` bằng bất kỳ web server tĩnh nào, ví dụ:

```bash
python3 -m http.server 8000 --directory public
```

Hoặc dùng script hỗ trợ cục bộ tùy chọn (`node server.js`, không dùng cho môi trường production):

```bash
npm start
```

## Sử dụng

- Hội thoại mặc định hiển thị avatar trống và số điện thoại theo dạng `+84 XX XXXXXXX`; chọn **Tùy chỉnh** để nhập số và đổi thanh trạng thái.
- Phần trăm pin được hiển thị cạnh biểu tượng pin trong bản xem trước.
- Soạn tin rồi nhấn nút gửi hoặc dấu **+**, sau đó chọn người gửi và giờ trong hộp thoại.
- Nhấn trực tiếp vào bong bóng tin nhắn để sửa nội dung, thời gian, người gửi hoặc xóa tin.
- Trên mobile, vuốt tin nhắn sang trái để xóa; trên PC, dùng **Xóa tất cả tin nhắn** trong bảng công cụ.
- Sau khi xóa, nhấn **Khôi phục tin nhắn mới xóa** để hoàn tác.
- Trên mobile, nhấn **Tạo** để mở trang kết quả; trên PC, nhấn **Tạo** để ẩn thao tác sửa.

Ứng dụng chỉ dựng giao diện mô phỏng trong trình duyệt; không gửi SMS hoặc iMessage thật.
