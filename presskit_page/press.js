document.addEventListener("DOMContentLoaded", function () {
  const popup = document.getElementById("subscription-popup");
  const subscribeButton = document.getElementById("subscribe-button");
  if (popup) {
    popup.addEventListener("click", function (event) {
      if (event.target === popup) popup.classList.remove("active");
    });
  }
  if (subscribeButton) {
    subscribeButton.addEventListener("click", function () {
      if (popup) popup.classList.remove("active");
    });
  }
});
