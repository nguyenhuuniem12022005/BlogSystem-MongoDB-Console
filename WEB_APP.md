# MongoDB Web Query Console

Web này cho phép nhập lệnh MongoDB trên trình duyệt, gửi về backend Node.js, thực thi trên MongoDB và trả kết quả lại web.

## Chạy ứng dụng

```bash
npm install
npm start
```

Mở:

```text
http://localhost:3000
```

Mặc định app kết nối:

```text
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB=blogDB
```

Nếu dùng MongoDB Atlas hoặc database khác:

```powershell
$env:MONGODB_URI="mongodb+srv://user:password@cluster.example.mongodb.net"
$env:MONGODB_DB="blogDB"
npm start
```

## Cách viết lệnh

Có thể viết như MongoDB shell, nhưng nên thêm `await` với các lệnh trả Promise.

Ví dụ đọc dữ liệu:

```javascript
await db.posts.find({ status: "published" }).sort({ published_at: -1 }).limit(10).toArray()
```

Ví dụ aggregation:

```javascript
await db.posts.aggregate([
  { $match: { status: "published" } },
  { $sort: { published_at: -1 } },
  { $limit: 10 }
]).toArray()
```

Ví dụ explain:

```javascript
await db.posts
  .find({ status: "published" })
  .sort({ published_at: -1 })
  .hint("idx_posts_feed")
  .explain("executionStats")
```

Ví dụ ghi dữ liệu:

```javascript
await db.users.insertOne({
  email: "webtest@example.com",
  username: "webtest",
  password: "hashed_password",
  role: "user",
  profile: {
    full_name: "Web Test",
    avatar: "https://example.com/avatar.png",
    bio: "Created from web"
  },
  created_at: new Date(),
  updated_at: new Date()
})
```

## Lưu ý

Backend không chặn các lệnh ghi/xóa như `insert`, `update`, `delete`, `drop`. Chỉ chạy web này trong môi trường học tập hoặc database test.
