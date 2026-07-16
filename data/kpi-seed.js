// 17 KPI theo 3 tôn chỉ — seed từ Sổ tay KPI v3
module.exports = [
  // TÔN CHỈ 1 — SẢN PHẨM CHẤT LƯỢNG
  { id:'fpy', pillar:1, star:true,  name:'FPY – Đạt ngay lần đầu', unit:'%', freq:'Tuần + Tháng', target:'≥ 98', redOp:'<', red:95, dir:'up', owner:'QC' },
  { id:'kiemnghiem', pillar:1, star:true, name:'Tỷ lệ đạt kiểm nghiệm', unit:'%', freq:'Tuần + Tháng', target:'≥ 98', redOp:'<', red:97, dir:'up', owner:'Lab QC' },
  { id:'phepham', pillar:1, star:false, name:'Tỷ lệ lỗi / phế phẩm', unit:'%', freq:'Tuần', target:'≤ 1', redOp:'>', red:2, dir:'down', owner:'SX' },
  // TÔN CHỈ 2 — AN TOÀN PHÁP LÝ
  { id:'thuhoi', pillar:2, star:true, name:'Số lô thu hồi', unit:'lô', freq:'Tháng', target:'= 0', redOp:'>', red:0, dir:'down', owner:'QA' },
  { id:'pif', pillar:2, star:true, name:'Hồ sơ PIF đúng quy định', unit:'%', freq:'Tuần + Tháng', target:'100', redOp:'<', red:100, dir:'up', owner:'QA-RA' },
  { id:'congbo', pillar:2, star:false, name:'Thông tin sản phẩm đúng công bố', unit:'%', freq:'Tháng', target:'100', redOp:'<', red:100, dir:'up', owner:'QA-RA' },
  { id:'truyvet', pillar:2, star:false, name:'Thời gian truy vết 1 lô', unit:'giờ', freq:'Tháng', target:'≤ 4', redOp:'>', red:4, dir:'down', owner:'QA' },
  // TÔN CHỈ 3 — HOẠT ĐỘNG HIỆU QUẢ
  { id:'oee', pillar:3, star:true, name:'OEE – Hiệu suất thiết bị tổng thể', unit:'%', freq:'Tuần + Tháng', target:'≥ 75', redOp:'<', red:65, dir:'up', owner:'SX' },
  { id:'kehoach', pillar:3, star:true, name:'Đạt kế hoạch sản xuất', unit:'%', freq:'Tuần', target:'≥ 95', redOp:'<', red:90, dir:'up', owner:'SX' },
  { id:'nangsuat', pillar:3, star:false, name:'Năng suất trung bình', unit:'SP/giờ', freq:'Tuần + Tháng', target:'≥ chuẩn', redOp:'<', red:0, dir:'up', owner:'SX' },
  { id:'loinguoi', pillar:3, star:false, name:'Lỗi do con người', unit:'%', freq:'Tháng', target:'≤ 10', redOp:'>', red:20, dir:'down', owner:'QA' },
  { id:'capa', pillar:3, star:false, name:'CAPA đúng hạn', unit:'%', freq:'Tuần', target:'≥ 90', redOp:'<', red:90, dir:'up', owner:'QA' },
  { id:'giathanh', pillar:3, star:false, name:'Giá thành / đơn vị SP', unit:'đ/SP', freq:'Tháng', target:'≤ ngân sách', redOp:'>', red:0, dir:'down', owner:'Kế toán' },
  { id:'haohut', pillar:3, star:false, name:'Hao hụt NVL', unit:'%', freq:'Tuần', target:'≤ 2', redOp:'>', red:3, dir:'down', owner:'SX' },
  { id:'otif', pillar:3, star:false, name:'OTIF – Giao đúng hạn & đủ', unit:'%', freq:'Tháng', target:'≥ 95', redOp:'<', red:95, dir:'up', owner:'Kho' },
  { id:'kaizen', pillar:3, star:false, name:'Giá trị tiết kiệm Kaizen', unit:'triệu đ', freq:'Tháng', target:'tăng', redOp:'<', red:0, dir:'up', owner:'Cải tiến' },
  { id:'sop', pillar:3, star:false, name:'Số SOP mới / cập nhật', unit:'SOP', freq:'Tháng', target:'kế hoạch', redOp:'<', red:0, dir:'up', owner:'QA' },
];
