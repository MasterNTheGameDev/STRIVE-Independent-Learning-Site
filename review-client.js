(function () {
	const form = document.querySelector("#review-form");
	const reviewList = document.querySelector("#review-list");
	const reviewCount = document.querySelector("#review-count");
	const status = document.querySelector("#review-status");
	const submitButton = form.querySelector('button[type="submit"]');
	const apiBaseUrl = (window.STRIVE_API_BASE_URL || "").replace(/\/+$/, "");
	let totalReviews = 0;

	function setStatus(message, state) {
		status.textContent = message;
		status.className = state ? `submission-status submission-status-${state}` : "submission-status";
	}

	function reviewElement(review) {
		const item = document.createElement("li");
		const article = document.createElement("article");
		article.className = "forum-post";

		const header = document.createElement("header");
		header.className = "forum-post-header";
		const avatar = document.createElement("div");
		avatar.className = "forum-avatar";
		avatar.setAttribute("aria-hidden", "true");
		avatar.textContent = review.username.trim().slice(0, 2).toUpperCase();

		const author = document.createElement("div");
		const username = document.createElement("h3");
		username.textContent = review.username;
		const date = document.createElement("p");
		date.className = "forum-post-date";
		date.textContent = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" })
			.format(new Date(review.createdAt));
		author.append(username, date);

		const rating = document.createElement("span");
		rating.className = "forum-post-label";
		rating.setAttribute("aria-label", `Rating: ${review.rating} out of 10`);
		rating.textContent = `${review.rating}/10`;
		header.append(avatar, author, rating);

		const content = document.createElement("div");
		content.className = "forum-post-content";
		const text = document.createElement("p");
		text.textContent = review.reviewText;
		content.append(text);
		article.append(header, content);
		item.append(article);
		return item;
	}

	function updateReviewCount() {
		const displayedReviews = reviewList.querySelectorAll("article").length;
		if (displayedReviews < totalReviews) {
			reviewCount.textContent = `Showing latest ${displayedReviews} of ${totalReviews} reviews`;
		} else {
			reviewCount.textContent = `${totalReviews} ${totalReviews === 1 ? "review" : "reviews"}`;
		}
	}

	function addReview(review) {
		const emptyState = reviewList.querySelector(".forum-empty");
		if (emptyState) reviewList.replaceChildren();
		reviewList.prepend(reviewElement(review));
		if (reviewList.children.length > 50) reviewList.lastElementChild.remove();
		totalReviews += 1;
		updateReviewCount();
	}

	async function loadReviews() {
		const response = await fetch(`${apiBaseUrl}/api/reviews`, { credentials: "include" });
		const result = await response.json();
		if (!response.ok) throw new Error(result.error || "Reviews could not be loaded.");
		if (!Array.isArray(result.reviews) || !Number.isInteger(result.total)) {
			throw new Error("The course API returned an invalid reviews response.");
		}

		totalReviews = result.total;
		reviewList.replaceChildren();
		if (result.reviews.length === 0) {
			const empty = document.createElement("li");
			empty.className = "forum-empty";
			empty.textContent = "No reviews yet. Be the first to share your experience.";
			reviewList.append(empty);
		} else {
			result.reviews.forEach((review) => reviewList.append(reviewElement(review)));
		}
		updateReviewCount();
	}

	form.addEventListener("submit", async function (event) {
		event.preventDefault();
		if (!form.reportValidity()) return;

		submitButton.disabled = true;
		setStatus("Submitting your review…");
		try {
			const response = await fetch(`${apiBaseUrl}/api/reviews`, {
				method: "POST",
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					username: form.elements.username.value,
					rating: Number(form.elements.rating.value),
					reviewText: form.elements.reviewText.value
				})
			});
			const result = await response.json();
			if (!response.ok) throw new Error(result.error || "Your review could not be submitted.");

			addReview(result.review);
			form.reset();
			setStatus("Your review is now posted.", "success");
		} catch (error) {
			setStatus(error.message || "The course API is unavailable. Please try again.", "error");
		} finally {
			submitButton.disabled = false;
		}
	});

	loadReviews().then(function () {
		setStatus("");
	}).catch(function () {
		setStatus("Reviews could not be loaded. Check that the course API is configured and available.", "error");
	});
})();
