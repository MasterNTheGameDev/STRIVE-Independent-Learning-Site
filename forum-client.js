(function () {
	const rulesTopicId = "rules";
	const storageKey = "strive-forum-data-v2";
	const legacyRepliesKey = "strive-forum-replies-v1";
	const maxTopics = 50;
	const maxUsernameLength = 40;
	const maxPostTitleLength = 120;
	const maxPostBodyLength = 2000;
	const maxReplyLength = 2000;
	const forumTags = ["General", "Lesson Content", "Quiz", "Activity", "Survey", "Suggestions", "Bug Reports"];
	const sampleReplyIds = ["sample-david", "sample-luis", "sample-nota"];
	const bannedSampleReplyIds = new Set(["sample-nota"]);

	const topicForm = document.querySelector("#forum-topic-form");
	const topicFormStatus = document.querySelector("#forum-topic-status");
	const topicSubmitButton = document.querySelector("#forum-topic-submit");
	const topicList = document.querySelector("#forum-topic-list");
	const topicLimit = document.querySelector("#forum-topic-limit");
	const replyForm = document.querySelector("#forum-reply-form");
	const replyFormHeading = document.querySelector("#reply-form-heading");
	const replyFormStatus = document.querySelector("#forum-reply-status");
	const replyContext = document.querySelector("#forum-reply-context");
	const replyContextLabel = document.querySelector("#forum-reply-context-label");
	const replyCancelButton = document.querySelector("#forum-reply-cancel");
	const storageStatus = document.querySelector("#forum-storage-status");
	const rulesThread = document.querySelector("#rules-thread");
	const rulesReplyList = document.querySelector("#forum-reply-list");
	const rulesReplyCount = document.querySelector("#forum-reply-count");
	const rulesReplyHeadingCount = document.querySelector("#forum-reply-heading-count");
	const userThreadView = document.querySelector("#user-thread-view");
	const selectedTopicCategory = document.querySelector("#selected-topic-category");
	const selectedTopicTitle = document.querySelector("#selected-topic-title");
	const selectedTopicReplyCount = document.querySelector("#selected-topic-reply-count");
	const selectedTopicPost = document.querySelector("#selected-topic-post");
	const selectedReplyList = document.querySelector("#selected-reply-list");
	const selectedReplyHeadingCount = document.querySelector("#selected-reply-heading-count");
	const forumContent = document.querySelector(".forum-content");
	const sampleReplyCount = rulesReplyList.querySelectorAll("[data-sample-reply]").length;
	const localOnlyMessage = "Temporary browser-only mode: topics and replies are saved in this browser and remain after refresh until this site's data is cleared. Other visitors will not see them.";

	let state = null;
	let activeTopicId = rulesTopicId;
	let activeReplyParentId = null;
	let storageLoadError = null;

	function setFormStatus(element, message, status) {
		element.textContent = message;
		element.className = status ? `submission-status submission-status-${status}` : "submission-status";
	}

	function isValidReply(reply) {
		return reply !== null
			&& typeof reply === "object"
			&& typeof reply.id === "string"
			&& reply.id.length > 0
			&& reply.id.length <= 100
			&& typeof reply.username === "string"
			&& reply.username.trim().length > 0
			&& reply.username.length <= maxUsernameLength
			&& typeof reply.replyText === "string"
			&& reply.replyText.trim().length > 0
			&& reply.replyText.length <= maxReplyLength
			&& (!Object.prototype.hasOwnProperty.call(reply, "parentId")
				|| (typeof reply.parentId === "string" && reply.parentId.length > 0 && reply.parentId.length <= 100))
			&& typeof reply.createdAt === "string"
			&& Number.isFinite(Date.parse(reply.createdAt));
	}

	function isValidTopic(topic) {
		return topic !== null
			&& typeof topic === "object"
			&& typeof topic.id === "string"
			&& /^topic-[A-Za-z0-9-]+$/.test(topic.id)
			&& typeof topic.username === "string"
			&& topic.username.trim().length > 0
			&& topic.username.length <= maxUsernameLength
			&& typeof topic.title === "string"
			&& topic.title.trim().length > 0
			&& topic.title.length <= maxPostTitleLength
			&& forumTags.includes(topic.category)
			&& typeof topic.body === "string"
			&& topic.body.trim().length > 0
			&& topic.body.length <= maxPostBodyLength
			&& typeof topic.createdAt === "string"
			&& Number.isFinite(Date.parse(topic.createdAt));
	}

	function isValidState(value) {
		if (value === null || typeof value !== "object" || Array.isArray(value)
			|| !Array.isArray(value.topics) || value.topics.length > maxTopics
			|| value.topics.some((topic) => !isValidTopic(topic))
			|| new Set(value.topics.map((topic) => topic.id)).size !== value.topics.length
			|| value.repliesByTopic === null || typeof value.repliesByTopic !== "object"
			|| Array.isArray(value.repliesByTopic)) {
			return false;
		}

		const topicIds = new Set(value.topics.map((topic) => topic.id));
		return Object.entries(value.repliesByTopic).every(([topicId, replies]) => {
			if ((topicId !== rulesTopicId && !topicIds.has(topicId))
				|| !Array.isArray(replies)
				|| !replies.every(isValidReply)) {
				return false;
			}

			const replyIds = new Set(replies.map((reply) => reply.id));
			if (replyIds.size !== replies.length || sampleReplyIds.some((id) => replyIds.has(id))) {
				return false;
			}
			const replyById = new Map(replies.map((reply) => [reply.id, reply]));
			for (const reply of replies) {
				if (!reply.parentId) continue;
				if (topicId === rulesTopicId && sampleReplyIds.includes(reply.parentId)) {
					if (bannedSampleReplyIds.has(reply.parentId)) return false;
				} else if (!replyById.has(reply.parentId)) {
					return false;
				}

				const visited = new Set([reply.id]);
				let parent = replyById.get(reply.parentId);
				while (parent) {
					if (visited.has(parent.id)) return false;
					visited.add(parent.id);
					parent = replyById.get(parent.parentId);
				}
			}
			return true;
		});
	}

	function readState() {
		let serializedState;
		try {
			serializedState = window.localStorage.getItem(storageKey);
		} catch {
			throw new Error("Browser storage is unavailable. Try opening the site in a normal browser window.");
		}

		if (serializedState !== null) {
			let savedState;
			try {
				savedState = JSON.parse(serializedState);
			} catch {
				throw new Error("Saved forum topics could not be read. Clear this site's saved data to reset them.");
			}
			if (!isValidState(savedState)) {
				throw new Error("Saved forum topics have an invalid format. Clear this site's saved data to reset them.");
			}
			return savedState;
		}

		let serializedLegacyReplies;
		try {
			serializedLegacyReplies = window.localStorage.getItem(legacyRepliesKey);
		} catch {
			throw new Error("Browser storage is unavailable. Try opening the site in a normal browser window.");
		}
		if (serializedLegacyReplies === null) {
			return { topics: [], repliesByTopic: {} };
		}

		let legacyReplies;
		try {
			legacyReplies = JSON.parse(serializedLegacyReplies);
		} catch {
			throw new Error("Previously saved forum replies could not be read. Clear this site's saved data to reset them.");
		}
		if (!Array.isArray(legacyReplies) || !legacyReplies.every(isValidReply)) {
			throw new Error("Previously saved forum replies have an invalid format. Clear this site's saved data to reset them.");
		}
		return { topics: [], repliesByTopic: { [rulesTopicId]: legacyReplies } };
	}

	function saveState(nextState) {
		try {
			window.localStorage.setItem(storageKey, JSON.stringify(nextState));
		} catch {
			throw new Error("Could not save this forum update in browser storage. Storage may be disabled or full.");
		}
		state = nextState;
	}

	function getReplies(topicId) {
		return state.repliesByTopic[topicId] || [];
	}

	function formatDate(dateString) {
		return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(dateString));
	}

	function createAvatar(username) {
		const avatar = document.createElement("div");
		avatar.className = "forum-avatar";
		avatar.setAttribute("aria-hidden", "true");
		avatar.textContent = username.trim().slice(0, 2).toUpperCase();
		return avatar;
	}

	function createAuthorBlock(username, dateString, headingTag) {
		const author = document.createElement("div");
		const name = document.createElement(headingTag);
		name.textContent = username;
		const date = document.createElement("p");
		date.className = "forum-post-date";
		date.textContent = `Posted ${formatDate(dateString)}`;
		author.append(name, date);
		return author;
	}

	function createReplyElement(reply) {
		const item = document.createElement("li");
		item.dataset.localReply = "";
		const article = document.createElement("article");
		article.className = "forum-post";
		const header = document.createElement("header");
		header.className = "forum-post-header";
		header.append(createAvatar(reply.username), createAuthorBlock(reply.username, reply.createdAt, "h4"));

		const content = document.createElement("div");
		content.className = "forum-post-content";
		const text = document.createElement("p");
		text.className = "forum-local-reply-text";
		text.textContent = reply.replyText;
		content.append(text);
		const actions = document.createElement("div");
		actions.className = "forum-post-actions";
		const replyButton = document.createElement("button");
		replyButton.type = "button";
		replyButton.className = "forum-reply-action";
		replyButton.dataset.replyTo = reply.id;
		replyButton.dataset.replyUsername = reply.username;
		replyButton.textContent = "Reply";
		actions.append(replyButton);

		article.append(header, content, actions);
		item.append(article);
		return item;
	}

	function renderReplyTree(list, replies, parentId) {
		replies
			.filter((reply) => (reply.parentId || null) === parentId)
			.forEach((reply) => {
				const item = createReplyElement(reply);
				list.append(item);
				if (replies.some((candidate) => candidate.parentId === reply.id)) {
					const nestedReplies = document.createElement("ol");
					nestedReplies.className = "forum-nested-replies";
					nestedReplies.setAttribute("aria-label", `Replies to ${reply.username}`);
					item.append(nestedReplies);
					renderReplyTree(nestedReplies, replies, reply.id);
				}
			});
	}

	function createSidebarEntry(topicId, title, index) {
		const item = document.createElement("li");
		const button = document.createElement("button");
		button.type = "button";
		button.className = "forum-topic-link";
		button.dataset.topicId = topicId;
		const indexLabel = document.createElement("span");
		indexLabel.textContent = String(index);
		button.append(indexLabel, document.createTextNode(title));
		if (topicId === activeTopicId) {
			button.classList.add("current-lesson");
			button.setAttribute("aria-current", "page");
		}
		item.append(button);
		return item;
	}

	function renderTopicList() {
		topicList.replaceChildren();
		topicList.append(createSidebarEntry(rulesTopicId, "Forum Rules", 1));
		state.topics.forEach((topic, index) => {
			topicList.append(createSidebarEntry(topic.id, topic.title, index + 2));
		});
		topicLimit.textContent = `${state.topics.length} of ${maxTopics} user-created topics`;
		topicSubmitButton.disabled = state.topics.length >= maxTopics;
		topicSubmitButton.textContent = topicSubmitButton.disabled ? "50-topic limit reached" : "Publish post";
	}

	function renderRulesReplies() {
		rulesReplyList.querySelectorAll("[data-local-reply]").forEach((item) => item.remove());
		const replies = getReplies(rulesTopicId);
		rulesReplyList.querySelectorAll(".forum-nested-replies").forEach((list) => list.replaceChildren());
		renderReplyTree(rulesReplyList, replies, null);
		sampleReplyIds.forEach((sampleId) => {
			const sampleReplies = document.querySelector(`#${sampleId}-replies`);
			if (sampleReplies) renderReplyTree(sampleReplies, replies, sampleId);
		});
		const count = sampleReplyCount + replies.length;
		rulesReplyCount.textContent = `${count} ${count === 1 ? "reply" : "replies"}`;
		rulesReplyHeadingCount.textContent = `(${count})`;
	}

	function renderUserTopic(topic) {
		selectedTopicCategory.textContent = topic.category;
		selectedTopicTitle.textContent = topic.title;

		const header = document.createElement("header");
		header.className = "forum-post-header";
		header.append(createAvatar(topic.username), createAuthorBlock(topic.username, topic.createdAt, "h3"));
		const originalLabel = document.createElement("span");
		originalLabel.className = "forum-post-label";
		originalLabel.textContent = "Original post";
		header.append(originalLabel);

		const content = document.createElement("div");
		content.className = "forum-post-content";
		const body = document.createElement("p");
		body.className = "forum-local-reply-text";
		body.textContent = topic.body;
		content.append(body);
		selectedTopicPost.replaceChildren(header, content);

		selectedReplyList.replaceChildren();
		const replies = getReplies(topic.id);
		renderReplyTree(selectedReplyList, replies, null);
		selectedTopicReplyCount.textContent = `${replies.length} ${replies.length === 1 ? "reply" : "replies"}`;
		selectedReplyHeadingCount.textContent = `(${replies.length})`;
	}

	function setReplyTarget(parentId, username) {
		activeReplyParentId = parentId;
		replyContext.hidden = !parentId;
		replyContextLabel.textContent = parentId
			? `Replying to ${username}. Your reply will appear beneath their post.`
			: "";
		if (parentId) {
			replyFormHeading.textContent = `Reply to ${username}`;
			return;
		}

		replyFormHeading.textContent = activeTopicId === rulesTopicId
			? "Reply to Forum Rules"
			: `Reply to ${state.topics.find((topic) => topic.id === activeTopicId).title}`;
	}

	function startReplyTo(parentId, username) {
		if (!state) return;
		const isSampleReply = activeTopicId === rulesTopicId && sampleReplyIds.includes(parentId);
		const canReplyToSample = isSampleReply && !bannedSampleReplyIds.has(parentId);
		const canReplyToUser = getReplies(activeTopicId).some((reply) => reply.id === parentId);
		if (!canReplyToSample && !canReplyToUser) return;

		setReplyTarget(parentId, username);
		setFormStatus(replyFormStatus, "");
		replyForm.elements.replyText.focus();
		replyForm.scrollIntoView({ behavior: "smooth", block: "center" });
	}

	function selectTopic(topicId, focusThread) {
		if (!state) return;
		if (topicId !== rulesTopicId && !state.topics.some((topic) => topic.id === topicId)) return;
		activeTopicId = topicId;
		setReplyTarget(null, null);
		topicList.querySelectorAll("[data-topic-id]").forEach((button) => {
			const selected = button.dataset.topicId === topicId;
			button.classList.toggle("current-lesson", selected);
			if (selected) button.setAttribute("aria-current", "page");
			else button.removeAttribute("aria-current");
		});

		const isRulesTopic = topicId === rulesTopicId;
		rulesThread.hidden = !isRulesTopic;
		userThreadView.hidden = isRulesTopic;
		if (!isRulesTopic) {
			const topic = state.topics.find((item) => item.id === topicId);
			renderUserTopic(topic);
		}
		setFormStatus(replyFormStatus, "");

		if (focusThread) {
			const target = isRulesTopic ? document.querySelector("#thread-title") : selectedTopicTitle;
			target.focus();
			target.scrollIntoView({ behavior: "smooth", block: "start" });
		}
	}

	function showStorageError(error) {
		storageLoadError = error;
		state = null;
		activeTopicId = rulesTopicId;
		rulesThread.hidden = false;
		userThreadView.hidden = true;
		topicSubmitButton.disabled = true;
		topicSubmitButton.textContent = "Forum storage unavailable";
		topicLimit.textContent = "Saved topics could not be loaded";
		topicList.replaceChildren(createSidebarEntry(rulesTopicId, "Forum Rules", 1));
		rulesReplyList.querySelectorAll("[data-local-reply]").forEach((item) => item.remove());
		rulesReplyCount.textContent = `${sampleReplyCount} replies`;
		rulesReplyHeadingCount.textContent = `(${sampleReplyCount})`;
		replyFormHeading.textContent = "Reply to Forum Rules";
		setReplyTarget(null, null);
		storageStatus.textContent = error.message;
		setFormStatus(topicFormStatus, error.message, "error");
		setFormStatus(replyFormStatus, error.message, "error");
	}

	topicList.addEventListener("click", function (event) {
		const button = event.target.closest("button[data-topic-id]");
		if (button) selectTopic(button.dataset.topicId, false);
	});

	forumContent.addEventListener("click", function (event) {
		const button = event.target.closest("button[data-reply-to]");
		if (button && !button.disabled) {
			startReplyTo(button.dataset.replyTo, button.dataset.replyUsername);
		}
	});

	replyCancelButton.addEventListener("click", function () {
		setReplyTarget(null, null);
		replyForm.elements.replyText.focus();
	});

	topicForm.addEventListener("submit", function (event) {
		event.preventDefault();
		if (!topicForm.reportValidity()) return;
		if (!state) {
			setFormStatus(topicFormStatus, storageLoadError.message, "error");
			return;
		}

		const username = topicForm.elements.username.value.trim();
		const title = topicForm.elements.title.value.trim();
		const category = topicForm.elements.category.value;
		const body = topicForm.elements.body.value.trim();
		if (!username || username.length > maxUsernameLength
			|| !title || title.length > maxPostTitleLength
			|| !forumTags.includes(category)
			|| !body || body.length > maxPostBodyLength) {
			setFormStatus(topicFormStatus, "Enter a username, title, existing category, and post within the listed limits.", "error");
			return;
		}
		if (state.topics.length >= maxTopics) {
			setFormStatus(topicFormStatus, `The browser-only forum is limited to ${maxTopics} user-created topics.`, "error");
			return;
		}

		const topic = {
			id: `topic-${Date.now()}-${Math.random().toString(36).slice(2)}`,
			username,
			title,
			category,
			body,
			createdAt: new Date().toISOString()
		};
		const nextState = {
			topics: [topic, ...state.topics],
			repliesByTopic: { ...state.repliesByTopic }
		};
		try {
			saveState(nextState);
			topicForm.reset();
			renderTopicList();
			setFormStatus(topicFormStatus, "Post saved in this browser only. Other visitors will not see it.", "success");
			selectTopic(topic.id, true);
		} catch (error) {
			setFormStatus(topicFormStatus, error.message || "The post could not be saved.", "error");
		}
	});

	replyForm.addEventListener("submit", function (event) {
		event.preventDefault();
		if (!replyForm.reportValidity()) return;
		if (!state) {
			setFormStatus(replyFormStatus, storageLoadError.message, "error");
			return;
		}

		const username = replyForm.elements.username.value.trim();
		const replyText = replyForm.elements.replyText.value.trim();
		if (!username || username.length > maxUsernameLength || !replyText || replyText.length > maxReplyLength) {
			setFormStatus(replyFormStatus, "Enter a username and reply within the listed limits.", "error");
			return;
		}

		const reply = {
			id: `reply-${Date.now()}-${Math.random().toString(36).slice(2)}`,
			username,
			replyText,
			createdAt: new Date().toISOString(),
			...(activeReplyParentId ? { parentId: activeReplyParentId } : {})
		};
		const nextState = {
			topics: [...state.topics],
			repliesByTopic: {
				...state.repliesByTopic,
				[activeTopicId]: [...getReplies(activeTopicId), reply]
			}
		};
		try {
			saveState(nextState);
			replyForm.reset();
			if (activeTopicId === rulesTopicId) renderRulesReplies();
			else renderUserTopic(state.topics.find((topic) => topic.id === activeTopicId));
			setReplyTarget(null, null);
			setFormStatus(replyFormStatus, "Reply saved in this browser only. Other visitors will not see it.", "success");
		} catch (error) {
			setFormStatus(replyFormStatus, error.message || "The reply could not be saved.", "error");
		}
	});

	window.addEventListener("storage", function (event) {
		if (event.key !== storageKey && event.key !== legacyRepliesKey && event.key !== null) return;
		try {
			state = readState();
			storageLoadError = null;
			storageStatus.textContent = localOnlyMessage;
			renderTopicList();
			if (activeTopicId !== rulesTopicId && !state.topics.some((topic) => topic.id === activeTopicId)) {
				activeTopicId = rulesTopicId;
			}
			renderRulesReplies();
			selectTopic(activeTopicId, false);
			setFormStatus(topicFormStatus, "");
			setFormStatus(replyFormStatus, "");
		} catch (error) {
			showStorageError(error);
		}
	});

	try {
		state = readState();
		renderTopicList();
		renderRulesReplies();
		selectTopic(rulesTopicId, false);
	} catch (error) {
		showStorageError(error);
	}
})();
