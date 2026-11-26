const closeOnClickCheckbox = document.getElementById("close-on-click");
const closePreviousCheckbox = document.getElementById("close-previous");

chrome.storage.local.get(
  { closePopupOnClick: true, closePreviousPopupOnNew: false },
  (items) => {
    closeOnClickCheckbox.checked = items.closePopupOnClick !== false;
    closePreviousCheckbox.checked = items.closePreviousPopupOnNew === true;
  }
);

closeOnClickCheckbox.addEventListener("change", () => {
  chrome.storage.local.set({ closePopupOnClick: closeOnClickCheckbox.checked });
});

closePreviousCheckbox.addEventListener("change", () => {
  chrome.storage.local.set({
    closePreviousPopupOnNew: closePreviousCheckbox.checked
  });
});
