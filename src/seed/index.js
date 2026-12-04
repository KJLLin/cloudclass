import { hashPassword, gzipBuffer, uid } from "../lib/crypto.js";
import { mimeOf } from "../lib/zip.js";
import { DEMO_RESOURCES, DEMO_PACKAGES } from "./demo-data.js";

const CLASS = "初二(3)班";

const TEACHERS = [{ username: "wang", name: "王老师", password: "Teacher@123", avatar: "leaf" }];

const STUDENTS = [
  { username: "xiaoming", name: "张晓明", password: "Student@123", avatar: "blue:🚀" },
  { username: "xiaohong", name: "李小红", password: "Student@123", avatar: "coral:🌱" },
  { username: "xiaogang", name: "王小龙", password: "Student@123", avatar: "teal:⚡" },
  { username: "linxi", name: "林小夕", password: "Student@123", avatar: "amber:✦" },
  { username: "chenyu", name: "陈宇", password: "Student@123", avatar: "night:🌙" },
  { username: "zhaolei", name: "赵磊", password: "Student@123", avatar: "slate" },
];

function iso(offsetMinutes = 0) {
  return new Date(Date.now() + offsetMinutes * 60000).toISOString();
}

function day(offset = 0) {
  return new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
}

async function insertUser(env, { username, name, password, avatar, role }) {
  const id = uid("u_");
  await env.DB.prepare(
    `INSERT INTO users (id, username, display_name, password_hash, role, class_name, avatar, points, created_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      username,
      name,
      await hashPassword(password),
      role,
      role === "student" ? CLASS : "",
      avatar || "blue",
      role === "student" ? 20 + Math.floor(Math.random() * 60) : 0,
      iso(-60 * 24 * 20),
      iso(-30)
    )
    .run();
  return id;
}

export async function seedDemoData(env, adminId) {
  const teacherId = await insertUser(env, { ...TEACHERS[0], role: "teacher" });
  const studentIds = [];
  for (const s of STUDENTS) {
    studentIds.push(await insertUser(env, { ...s, role: "student" }));
  }

  // 教学资源
  const resourceIds = [];
  const byTitle = {};
  let i = 0;
  for (const item of DEMO_RESOURCES) {
    const raw = new TextEncoder().encode(item.html);
    const gz = await gzipBuffer(raw);
    const id = uid("r_");
    const created = iso(-60 * 24 * (DEMO_RESOURCES.length - i) * 2);
    await env.DB.prepare(
      `INSERT INTO resources (id, title, summary, kind, category, tags, cover, content, size, author_id,
        visibility, class_name, status, views, likes, featured, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'public', '', 'published', ?, ?, ?, ?, ?)`
    )
      .bind(
        id, item.title, item.summary, item.kind, item.category, item.tags.join(","), item.cover,
        gz, raw.byteLength, teacherId,
        60 + Math.floor(Math.random() * 260), Math.floor(Math.random() * 24),
        i < 2 ? 1 : 0, created, created
      )
      .run();
    resourceIds.push(id);
    byTitle[item.title] = id;
    i++;
  }

  // 多文件课件包
  for (const pkg of DEMO_PACKAGES) {
    const id = uid("r_");
    const created = iso(-60 * 24 * 2);
    let total = 0;
    const rows = [];
    for (const f of pkg.files) {
      const raw = new TextEncoder().encode(f.text);
      total += raw.byteLength;
      rows.push({
        path: f.path,
        type: mimeOf(f.path),
        size: raw.byteLength,
        gz: await gzipBuffer(raw),
      });
    }
    await env.DB.prepare(
      `INSERT INTO resources (id, title, summary, kind, category, tags, cover, content, size, author_id,
        visibility, class_name, status, views, likes, featured, created_at, updated_at)
       VALUES (?, ?, ?, 'pkg', ?, ?, ?, NULL, ?, ?, 'public', '', 'published', ?, ?, 0, ?, ?)`
    )
      .bind(
        id, pkg.title, pkg.summary, pkg.category, pkg.tags.join(","), pkg.cover,
        total, teacherId,
        40 + Math.floor(Math.random() * 200), Math.floor(Math.random() * 20),
        created, created
      )
      .run();
    for (const r of rows) {
      await env.DB.prepare(
        `INSERT INTO resource_files (id, resource_id, path, content_type, size, data, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
        .bind(uid("f_"), id, r.path, r.type, r.size, r.gz, created)
        .run();
    }
    byTitle[pkg.title] = id;
  }

  // 公告
  const anns = [
    ["欢迎来到云课堂", "这里是本班的教学资源中心。左侧可以按学科筛选课件和小游戏，任务中心查看老师布置的作业。学习时长会累计到排行榜，快去体验吧！", 1],
    ["本周学习任务已发布", "本周的任务是完成「函数图像实验室」的探究报告，下周一前提交。", 0],
  ];
  for (const [title, content, pinned] of anns) {
    await env.DB.prepare(
      "INSERT INTO announcements (id, title, content, author_id, class_name, pinned, created_at) VALUES (?, ?, ?, ?, '', ?, ?)"
    )
      .bind(uid("n_"), title, content, teacherId, pinned, iso(-120 * (pinned ? 3 : 1)))
      .run();
  }

  // 任务
  const tasks = [
    {
      title: "探究二次函数图像与系数的关系",
      description: "打开「函数图像实验室」，分别固定 b、c 不变，改变 a 的值，记录图像的开口方向与开口大小的变化规律，用自己的话总结成 3 条结论提交。",
      resourceId: byTitle["函数图像实验室"],
      due: iso(60 * 24 * 3),
    },
    {
      title: "完成一次光合作用实验记录",
      description: "在模拟实验室中把光照调到 20%，然后逐步提高光照强度，观察产氧速率并记录拐点。思考：什么时候 CO₂ 成为限制因素？",
      resourceId: byTitle["光合作用模拟实验室"],
      due: iso(60 * 24 * 5),
    },
  ];
  const taskIds = [];
  for (const t of tasks) {
    const id = uid("t_");
    taskIds.push(id);
    await env.DB.prepare(
      `INSERT INTO assignments (id, title, description, resource_id, class_name, due_at, points, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 10, ?, ?)`
    )
      .bind(id, t.title, t.description, t.resourceId, CLASS, t.due, teacherId, iso(-60 * 20))
      .run();
  }

  // 提交与批改
  const answers = [
    "结论一：a 决定开口方向，a>0 向上，a<0 向下。结论二：|a| 越大开口越小。结论三：对称轴是 x = -b/2a，与 c 无关。",
    "光照低于 40% 时产氧速率随光照上升，超过 40% 后基本不变，此时 CO₂ 浓度成为限制因素。",
    "我记录了 6 组数据，发现顶点坐标可以用公式 (-b/2a, (4ac-b²)/4a) 直接算出来。",
  ];
  for (let s = 0; s < 4; s++) {
    const sid = studentIds[s];
    const subId = uid("s_");
    await env.DB.prepare(
      `INSERT INTO submissions (id, assignment_id, student_id, content, status, score, feedback, submitted_at, graded_at, graded_by)
       VALUES (?, ?, ?, ?, 'graded', ?, ?, ?, ?, ?)`
    )
      .bind(subId, taskIds[0], sid, answers[s % answers.length], 82 + s * 4, "思路清晰，结论完整，继续保持！", iso(-60 * 12), iso(-60 * 6), teacherId)
      .run();
  }

  // 点赞 / 评论 / 学习记录
  const comments = [
    "这个实验太直观了，一看就懂！",
    "老师，为什么 a=0 的时候图像变成直线了？",
    "已经在家里玩了 3 遍单词游戏，得分 210！",
    "建议增加一个保存数据的功能～",
  ];
  for (let s = 0; s < studentIds.length; s++) {
    const sid = studentIds[s];
    for (let r = 0; r < resourceIds.length; r++) {
      if (Math.random() < 0.7) {
        await env.DB.prepare("INSERT OR IGNORE INTO likes (resource_id, user_id, created_at) VALUES (?, ?, ?)")
          .bind(resourceIds[r], sid, iso(-Math.floor(Math.random() * 5000)))
          .run();
      }
      for (let d = 0; d < 7; d++) {
        if (Math.random() < 0.55) {
          const seconds = 120 + Math.floor(Math.random() * 1500);
          await env.DB.prepare(
            "INSERT INTO activities (id, user_id, resource_id, action, seconds, day, created_at) VALUES (?, ?, ?, 'view', ?, ?, ?)"
          )
            .bind(uid("a_"), sid, resourceIds[r], seconds, day(-d), iso(-d * 1440))
            .run();
        }
      }
    }
    if (s < comments.length) {
      await env.DB.prepare("INSERT INTO comments (id, resource_id, user_id, content, created_at) VALUES (?, ?, ?, ?, ?)")
        .bind(uid("c_"), resourceIds[s % resourceIds.length], sid, comments[s], iso(-60 * 30))
        .run();
    }
  }

  // 同步点赞计数
  await env.DB.exec(
    "UPDATE resources SET likes = (SELECT COUNT(*) FROM likes l WHERE l.resource_id = resources.id)"
  );

  return { teacherId, studentIds };
}
