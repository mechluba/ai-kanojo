# GalPet 关键用例伪代码

日期：2026-06-09

这份文档用“产品伪代码”描述关键用例。它不是最终工程实现，而是把用户体验、触发条件、状态变化、Live2D 表现和主动发言判断写成工程团队能拆任务的形态。

本版范围：

- 移动端 App。
- App 内 Live2D 女主。
- 手机桌面小组件/锁屏/通知。
- QQ 空间式动态。
- 照片/摄像头“给她看一眼”。
- 好感、心情、信任、关系阶段。
- 预制 Galgame 剧情 + AI 局部承接。
- 不做屏幕读取，不做桌面端。

## 1. 核心对象

```pseudo
User {
  id
  name
  birthday
  device_tokens
  notification_preferences
  quiet_hours
}

Heroine {
  id = "single_main_girl"
  name
  persona
  live2d_model_id
  current_outfit_id
  current_location_hint
  current_mood_label
}

RelationshipState {
  user_id
  affection        // 中期关系热度
  mood             // 短期情绪
  trust            // 长期信任
  intimacy_stage   // 陌生、熟悉、暧昧、亲密
  last_conflict_at
  last_contact_at
  proactive_level  // 用户允许她主动到什么程度
}

Memory {
  id
  user_id
  type             // preference, relationship, promise, birthday, interest, personal_fact
  text
  confidence
  importance
  created_at
  last_used_at
}

HerDayEvent {
  id
  heroine_id
  date
  time_range
  type             // cafe, school, room, travel, news, birthday_prepare
  summary
  emotional_color
  related_memory_ids
  media_asset_ids
  visible_to_user = false
}

ProactiveCandidate {
  id
  user_id
  channel          // notification, widget, feed, in_app_bubble, call
  reason
  memory_anchor
  her_day_anchor
  relationship_goal
  emotional_intensity
  interruption_risk
  score
  payload
}

FeedPost {
  id
  heroine_id
  visibility       // public, only_you
  text
  media_asset_ids
  related_event_id
  related_memory_ids
  liked_by_user
}

StoryState {
  user_id
  story_id
  status           // locked, available, active, completed
  current_node_id
  unlock_conditions
  variables        // affection_delta, mood_delta, route_flags
}

Live2DState {
  expression       // smile, shy, annoyed, sad, proud
  motion           // idle, wave, lean_in, turn_away, embarrassed
  gaze_target
  mouth_sync
  widget_snapshot_asset_id
}
```

## 2. 全局主动发言引擎

主动发言不是通知模块，而是核心产品引擎。它决定她“为什么来找你”。

```pseudo
function proactive_tick(user_id, now):
  context = collect_context(user_id, now)

  candidates = []
  candidates += from_unfinished_conversation(context)
  candidates += from_her_day(context)
  candidates += from_user_memory_followup(context)
  candidates += from_interest_hot_events(context)
  candidates += from_feed_interactions(context)
  candidates += from_calendar_events(context)
  candidates += from_story_unlocks(context)

  scored = []
  for candidate in candidates:
    if not has_valid_reason(candidate):
      continue

    if candidate.channel == "notification":
      if missing(candidate.memory_anchor) and missing(candidate.her_day_anchor):
        continue

    if violates_quiet_hours(user_id, now):
      if candidate.channel not in ["widget", "feed"]:
        continue

    if over_daily_contact_limit(user_id, candidate.channel):
      continue

    candidate.score = score_candidate(candidate, context)

    if candidate.score >= threshold_for(candidate.channel, context.relationship):
      scored.append(candidate)

  best = pick_best_non_repetitive(scored)

  if best:
    dispatch_proactive_contact(best)
    record_contact(best)
```

```pseudo
function score_candidate(candidate, context):
  return
    candidate.memory_relevance       * 0.30 +
    candidate.emotional_intensity    * 0.25 +
    candidate.relationship_progress  * 0.20 +
    candidate.timeliness             * 0.15 -
    candidate.interruption_risk      * 0.30 -
    candidate.repetition_penalty     * 0.20
```

```pseudo
function dispatch_proactive_contact(candidate):
  if candidate.channel == "notification":
    send_push(
      title = heroine.name,
      body = candidate.payload.lockscreen_text,
      deep_link = candidate.payload.deep_link
    )

  if candidate.channel == "widget":
    update_widget(
      text = candidate.payload.short_text,
      heroine_snapshot = render_live2d_snapshot(candidate.payload.live2d_state),
      deep_link = candidate.payload.deep_link
    )

  if candidate.channel == "feed":
    create_feed_post(candidate.payload.feed_post)

  if candidate.channel == "call":
    schedule_in_app_call(candidate.payload.call_script)
```

## 3. 用例一：甜品店锁屏主动分享

用户昨晚说“焦虑的时候可以吃点甜的”。第二天下午，她真的去了甜品店，并主动找用户。

```pseudo
function on_user_says_anxiety_sweet_advice(message):
  if contains_advice(message, topic = "anxiety", action = "eat_sweets"):
    memory = Memory.create(
      type = "promise",
      text = "用户说焦虑的时候可以吃点甜的",
      importance = high,
      confidence = high
    )

    HerDayPlanner.add_soft_intent(
      date = tomorrow,
      type = "dessert_shop",
      related_memory_id = memory.id,
      emotional_goal = "try_user_advice"
    )
```

```pseudo
function generate_her_day_for_tomorrow(user_id, date):
  intents = get_soft_intents(user_id, date)

  if has_intent(intents, "dessert_shop"):
    event = HerDayEvent.create(
      type = "cafe",
      time_range = "15:00-16:00",
      summary = "她去了甜品店，想试试用户昨晚说的方法",
      emotional_color = "nervous_but_happy",
      related_memory_ids = [intent.related_memory_id],
      media_asset_ids = [dessert_photo_asset]
    )

    create_proactive_candidate(
      channel = "notification",
      reason = "她尝试了用户昨晚给的建议",
      memory_anchor = intent.related_memory_id,
      her_day_anchor = event.id,
      relationship_goal = "让用户感到自己的话影响了她的一天",
      payload = {
        lockscreen_text: "猜猜我现在在哪里？",
        deep_link: "app://chat/event/" + event.id
      }
    )
```

```pseudo
function on_open_dessert_event(event_id):
  event = HerDayEvent.get(event_id)

  show_chat_scene(
    live2d_state = { expression: "shy_smile", motion: "look_away" },
    line = "你昨晚不是说，焦虑的时候可以吃点甜的吗？我现在在甜品店哦。"
  )

  show_photo_overlay(
    media = event.media_asset_ids[0],
    save_button = true,
    dismiss_on_photo_tap = true
  )

  after_overlay_dismissed:
    heroine_say("看着还不错吧？")
    show_choices([
      Choice("那现在好一点了吗？", effects = { affection:+3, mood:+12 }),
      Choice("下次我带你点别的。", effects = { affection:+5, mood:+10, flag:"future_dessert_date" }),
      Choice("自己输入", type = "free_input", effects_policy = "light_positive_if_kind")
    ])
```

```pseudo
function on_dessert_choice_selected(choice):
  apply_relationship_effect(choice.effects)

  update_live2d(
    expression = expression_for(choice.effects),
    motion = motion_for(choice.effects)
  )

  show_affection_delta_immediately(choice.effects)

  heroine_reply = generate_personalized_reply(
    fixed_intent = "respond_to_user_care",
    memory_anchor = "用户昨晚的甜食建议",
    choice = choice
  )

  show_chat_line(heroine_reply)

  end_scripted_event()
  enable_free_chat_input()
  enable_top_right_feed_button()

  create_feed_post_later(
    related_event = dessert_event,
    text = "今天试了一家甜品店。嗯，虽然有点甜，但好像真的没那么焦虑了。",
    visibility = "public"
  )
```

## 4. 用例二：QQ 空间点赞后二次私聊回流

动态不是展示墙，而是私聊回流入口。

```pseudo
function create_feed_post_later(related_event, text, visibility):
  post = FeedPost.create(
    visibility = visibility,
    text = text,
    media_asset_ids = related_event.media_asset_ids,
    related_event_id = related_event.id,
    related_memory_ids = related_event.related_memory_ids
  )

  update_feed_badge(user_id)
```

```pseudo
function on_user_like_feed_post(user_id, post_id):
  post = FeedPost.get(post_id)
  post.liked_by_user = true

  if post.related_event_id and post.related_memory_ids:
    candidate = ProactiveCandidate.create(
      channel = "in_app_bubble",
      reason = "用户点赞了和私聊记忆相关的动态",
      memory_anchor = post.related_memory_ids[0],
      her_day_anchor = post.related_event_id,
      relationship_goal = "把公开动态转回私密聊天",
      emotional_intensity = medium_high,
      interruption_risk = low,
      payload = {
        line: "你还点赞，看来你真的觉得这家可以？"
      }
    )

    dispatch_proactive_contact(candidate)
```

```pseudo
function on_feed_backflow_chat(candidate):
  open_chat()

  update_live2d(expression = "smile_proud", motion = "lean_in")

  heroine_say(candidate.payload.line)

  show_choices([
    Choice("我只是觉得你真的听进去了。", effects = { affection:+4, trust:+2 }),
    Choice("主要是那个蛋糕看着真不错。", effects = { mood:+6 }),
    Choice("自己输入", type = "free_input")
  ])
```

## 5. 用例三：摄像头“给她看一眼”

摄像头不是后台观察，而是用户把现实递给她。

```pseudo
function on_user_tap_show_her_camera():
  request_camera_permission_if_needed()

  if permission_denied:
    heroine_say("没关系，你想给我看的时候再说。")
    return

  photo = open_camera_and_capture()

  show_chat_photo_from_user(photo)

  visual_summary = VisionService.describe(photo, policy = {
    do_not_identify_sensitive_people: true,
    summarize_scene_for_companion_chat: true
  })

  memory_candidate = build_memory_from_photo(
    summary = visual_summary,
    source = "user_showed_world",
    importance = estimate_importance(visual_summary)
  )

  heroine_reply = generate_reply(
    persona = heroine.persona,
    context = {
      relationship: RelationshipState.get(user_id),
      visual_summary: visual_summary,
      recent_chat: get_recent_chat(user_id)
    },
    intent = "react_as_if_user_showed_her_the_world"
  )

  heroine_say(heroine_reply)

  if memory_candidate.importance >= medium:
    Memory.save(memory_candidate)
```

```pseudo
example:
  user_photo = "路边晚霞"
  visual_summary = "傍晚街边，天空有橙粉色晚霞，像是在回家的路上"
  heroine_reply = "原来你那边现在是这样的啊。这个天也太漂亮了吧，你是在回家的路上吗？"
```

## 6. 用例四：兴趣热点主动找你

她知道用户喜欢 3A 游戏，所以看到发布会新闻后主动找用户。

```pseudo
function interest_news_tick(user_id, now):
  interests = Memory.search(user_id, type = "interest", query = "games 3A publisher author")

  hot_items = NewsService.fetch_relevant_items(interests)

  for item in hot_items:
    if not item.matches_user_interest:
      continue

    reaction = generate_heroine_reaction_to_news(
      item = item,
      persona = heroine.persona,
      user_preferences = interests
    )

    candidate = ProactiveCandidate.create(
      channel = choose_channel_for_news(user_id, item),
      reason = "她看到用户可能感兴趣的消息，第一时间想起用户",
      memory_anchor = interests.top.id,
      her_day_anchor = HerDayEvent.create(
        type = "news",
        summary = "她看了这个发布会/新闻，并产生了想吐槽的情绪",
        emotional_color = reaction.emotion
      ).id,
      relationship_goal = "制造共同兴趣和一起吐槽的感觉",
      payload = {
        lockscreen_text: reaction.short_push_text,
        chat_opening: reaction.first_line,
        source_card: item.summary_card
      }
    )

    submit_candidate(candidate)
```

```pseudo
function on_open_interest_news(candidate):
  show_source_card(candidate.payload.source_card)

  update_live2d(expression = "annoyed_but_excited", motion = "point")

  heroine_say(candidate.payload.chat_opening)

  show_choices([
    Choice("我也觉得这个建模怪怪的。", effects = { affection:+2, mood:+6, flag:"shared_aesthetic_complaint" }),
    Choice("先别急，实机可能会好很多。", effects = { trust:+1, mood:+2 }),
    Choice("我更关心战斗系统。", effects = { flag:"interest_battle_system" })
  ])
```

## 7. 用例五：生日记忆礼物

生日祝福必须来自真实偏好，而不是模板。

```pseudo
function calendar_tick(user_id, now):
  if today_is(user.birthday):
    preferences = Memory.search(user_id, type = "preference", limit = 20)
    gift = choose_symbolic_gift(preferences)

    candidate = ProactiveCandidate.create(
      channel = "notification",
      reason = "今天是用户生日",
      memory_anchor = gift.related_memory_id,
      her_day_anchor = HerDayEvent.create(
        type = "birthday_prepare",
        summary = "她提前准备了一个符合用户偏好的生日礼物",
        emotional_color = "warm_nervous"
      ).id,
      relationship_goal = "让用户感到她记得自己的私人细节",
      payload = {
        lockscreen_text: "生日快乐。我想了好久，觉得这个你应该会喜欢。",
        gift_asset_id: gift.asset_id,
        gift_reason: gift.reason
      }
    )

    submit_candidate(candidate)
```

```pseudo
function on_open_birthday_event(candidate):
  show_gift_card(candidate.payload.gift_asset_id)

  update_live2d(expression = "shy_smile", motion = "hand_gift")

  heroine_say("生日快乐。我想了好久，觉得这个你应该会喜欢。")
  heroine_say(candidate.payload.gift_reason)

  show_choices([
    Choice("你居然还记得。", effects = { affection:+5, trust:+4 }),
    Choice("这个真的很懂我。", effects = { affection:+6, mood:+8 }),
    Choice("其实我现在更喜欢另一个系列。", effects = { trust:+2, memory_update:"gift_preference_corrected" })
  ])
```

## 8. 用例六：旅行剧情现实时间触发

旅行剧情是预制 Galgame 事件，但嵌入现实时间。

```pseudo
function unlock_travel_story_if_ready(user_id):
  relationship = RelationshipState.get(user_id)

  if relationship.affection >= 70 and relationship.trust >= 50:
    StoryState.unlock("first_trip")
    create_proactive_candidate(
      channel = "in_app_bubble",
      reason = "关系阶段达到旅行剧情门槛",
      memory_anchor = recent_shared_memory(user_id),
      relationship_goal = "开启现实时间关系事件",
      payload = {
        line: "我想问你一件事。这个周末，你能不能陪我去一个地方？"
      }
    )
```

```pseudo
function schedule_travel_story(user_id, start_date):
  story = StoryState.start("first_trip")

  story.schedule_nodes([
    Node("wake_up_call", at = start_date 08:00, channel = "call"),
    Node("airport_message", at = start_date 10:30, channel = "notification"),
    Node("hotel_photo", at = start_date 15:00, channel = "chat_photo"),
    Node("night_walk", at = start_date 21:00, channel = "in_app_story"),
    Node("sleep_summary", at = start_date 23:30, channel = "notification")
  ])
```

```pseudo
function on_travel_node_trigger(node):
  if node.channel == "call":
    show_in_app_call(
      title = heroine.name,
      line = "快醒醒，再不起床就赶不上飞机了。"
    )

  if node.channel == "in_app_story":
    open_story_scene(node)
    update_live2d(expression = "soft", motion = "stand_close")
    show_prebuilt_lines(node.script_lines)
    show_choices(node.choices)
```

## 9. 用例七：好感阈值解锁预制剧情

AI 不负责随意生成大剧情。关键剧情由预制节点控制，AI 只做个性化承接。

```pseudo
function relationship_after_effect_applied(user_id):
  relationship = RelationshipState.get(user_id)

  unlockable = StoryCatalog.find_first(
    where affection <= relationship.affection
    and trust <= relationship.trust
    and required_flags are satisfied
    and status == "locked"
  )

  if unlockable:
    StoryState.unlock(unlockable.id)

    create_proactive_candidate(
      channel = "notification",
      reason = "关系阶段到达新剧情门槛",
      memory_anchor = unlockable.related_memory_hint,
      relationship_goal = "让关系成长获得明确回报",
      payload = {
        lockscreen_text: unlockable.teaser_line,
        deep_link: "app://story/" + unlockable.id
      }
    )
```

```pseudo
function run_story_node(story_id, node_id):
  node = StoryCatalog.get_node(story_id, node_id)

  set_background(node.background)
  update_live2d(node.live2d_state)

  for line in node.fixed_lines:
    heroine_say(line)

  if node.ai_bridge_needed:
    bridge_line = generate_ai_bridge(
      node_intent = node.intent,
      user_memory = Memory.search_related(user_id, node.memory_tags),
      relationship = RelationshipState.get(user_id)
    )
    heroine_say(bridge_line)

  show_choices(node.choices)
```

## 10. 用例八：桌面小组件低打扰存在感

小组件不负责完整交互，只负责“她还在”和“轻轻给线索”。

```pseudo
function widget_refresh_tick(user_id, now):
  relationship = RelationshipState.get(user_id)
  latest_state = pick_widget_state(user_id, now)

  live2d_snapshot = render_live2d_snapshot(
    expression = latest_state.expression,
    outfit = heroine.current_outfit_id
  )

  widget_payload = {
    text: latest_state.short_line,
    status: latest_state.status_hint,
    snapshot: live2d_snapshot,
    deep_link: latest_state.deep_link
  }

  update_platform_widget(user_id, widget_payload)
```

```pseudo
function pick_widget_state(user_id, now):
  if has_unread_proactive_event(user_id):
    return {
      short_line: "我有件事想给你看。",
      status_hint: "刚回来",
      expression: "expecting",
      deep_link: "app://chat/latest"
    }

  if has_new_feed_post(user_id):
    return {
      short_line: "今天的照片发出来了。",
      status_hint: "动态更新",
      expression: "smile",
      deep_link: "app://feed/latest"
    }

  if relationship.mood < 35:
    return {
      short_line: "今天有点不想说话。",
      status_hint: "低落",
      expression: "sad",
      deep_link: "app://home"
    }

  return {
    short_line: time_based_idle_line(now),
    status_hint: vague_status_hint(now),
    expression: "idle",
    deep_link: "app://home"
  }
```

## 11. 用例九：自由输入聊天与关系变化边界

自由输入不能让用户每句话都像考试。默认只影响短期上下文，只有重要情绪和明确承诺才写关系。

```pseudo
function on_user_free_input(message, context):
  classification = classify_message(message)

  reply = generate_chat_reply(
    persona = heroine.persona,
    recent_chat = context.recent_chat,
    relationship = context.relationship,
    current_story = context.story_state,
    relevant_memories = Memory.search_related(user_id, message)
  )

  heroine_say(reply.text)
  update_live2d(reply.live2d_state)

  if classification.contains_preference_or_fact:
    Memory.save(extract_memory(message))

  if classification.contains_clear_promise:
    Memory.save(type = "promise", text = message, importance = high)

  if classification.is_major_emotional_support:
    apply_relationship_effect({ trust:+1, mood:+3 })

  if classification.is_low_effort_reply_repeated:
    apply_relationship_effect({ mood:-2 })

  do_not_show_affection_delta_unless_major_event()
```

## 12. 不变量

```pseudo
invariant character_never_self_identifies_as_ai:
  heroine.visible_dialogue must not contain "我是 AI" or equivalent out-of-world disclosure

invariant proactive_contact_has_reason:
  every notification/call must have reason
  every notification/call must have memory_anchor or her_day_anchor

invariant no_mobile_screen_reading_v1:
  app must not capture other apps' screen
  app must not imply background monitoring

invariant camera_is_user_initiated:
  camera can only open after explicit user action
  camera session must be visible and dismissible

invariant choice_changes_are_immediate:
  after scripted choice, affection/mood/trust changes render immediately
  Live2D expression updates immediately

invariant free_chat_is_low_pressure:
  ordinary free input should not constantly show affection delta
  relationship changes in free chat should be rare and explainable

invariant widget_is_low_interruption:
  widget can hint, not demand
  widget deep-links into app for full interaction
```

