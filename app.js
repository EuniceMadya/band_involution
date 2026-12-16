/**
 * !nvolution Band Website Controller
 * Implements custom Web Audio synthesizer for live playback, interactive UI modals,
 * mobile menu toggle, active scroll highlights, and form submissions.
 */

document.addEventListener('DOMContentLoaded', () => {
  
  // Initialize dynamic copyright year
  const yearSpan = document.getElementById('copyright-year');
  if (yearSpan) {
    yearSpan.textContent = new Date().getFullYear();
  }

  /* ==========================================
   * MOBILE MENU TOGGLE
   * ========================================== */
  const navToggle = document.getElementById('nav-toggle');
  const navMenu = document.getElementById('nav-menu');
  
  if (navToggle && navMenu) {
    navToggle.addEventListener('click', () => {
      navToggle.classList.toggle('open');
      navMenu.classList.toggle('open');
      
      // Prevent scroll when menu is open
      if (navMenu.classList.contains('open')) {
        document.body.style.overflow = 'hidden';
      } else {
        document.body.style.overflow = '';
      }
    });

    // Close mobile menu when clicking a link
    const navLinks = document.querySelectorAll('.nav-link');
    navLinks.forEach(link => {
      link.addEventListener('click', () => {
        navToggle.classList.remove('open');
        navMenu.classList.remove('open');
        document.body.style.overflow = '';
      });
    });
  }

  /* ==========================================
   * NAVBAR SCROLL EFFECT (safe when header loads async via layout-loader.js)
   * ========================================== */
  const handleScroll = () => {
    const navbar = document.getElementById('navbar');
    if (navbar) {
      if (window.scrollY > 50) {
        navbar.classList.add('scrolled');
      } else {
        navbar.classList.remove('scrolled');
      }
    }
    
    // Highlight active menu item on scroll
    const scrollPosition = window.scrollY + 150;
    const sections = document.querySelectorAll('section');
    const navLinks = document.querySelectorAll('.nav-link');
    
    sections.forEach(section => {
      const top = section.offsetTop;
      const height = section.offsetHeight;
      const id = section.getAttribute('id');
      
      if (scrollPosition >= top && scrollPosition < top + height) {
        navLinks.forEach(link => {
          link.classList.remove('active');
          if (link.getAttribute('href') === `#${id}`) {
            link.classList.add('active');
          }
        });
      }
    });
  };
  
  window.addEventListener('scroll', handleScroll);
  handleScroll(); // Run initially

  /* ==========================================
   * NEWSLETTER / CONTACT FORM VALIDATION
   * ========================================== */
  const newsletterForm = document.getElementById('form-newsletter');
  const feedbackMessage = document.getElementById('form-feedback');
  
  if (newsletterForm) {
    newsletterForm.addEventListener('submit', (e) => {
      e.preventDefault();
      
      const nameVal = document.getElementById('input-name').value.trim();
      const emailVal = document.getElementById('input-email').value.trim();
      const messageVal = document.getElementById('input-message').value.trim();
      const submitBtn = document.getElementById('btn-submit-newsletter');
      
      if (!nameVal || !emailVal) {
        feedbackMessage.textContent = "Please provide a valid name and email address.";
        feedbackMessage.className = "form-message error";
        feedbackMessage.style.display = "block";
        return;
      }
      
      // Cyberpunk sending/loading visual state
      const originalBtnText = submitBtn.textContent;
      submitBtn.textContent = "Encrypting transmission...";
      submitBtn.disabled = true;
      feedbackMessage.style.display = "none";

      // FormSubmit AJAX Submission
      fetch("https://formsubmit.co/ajax/bandinvolution@gmail.com", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify({
          name: nameVal,
          email: emailVal,
          message: messageVal
        })
      })
      .then(response => response.json())
      .then(data => {
        submitBtn.textContent = originalBtnText;
        submitBtn.disabled = false;

        if (data.success === "true" || data.success === true) {
          feedbackMessage.textContent = `Transmission successfully routed to anti-involution grid. Secure connection established, ${nameVal}!`;
          feedbackMessage.className = "form-message success";
          feedbackMessage.style.display = "block";
          newsletterForm.reset();
        } else {
          throw new Error("Transmission error");
        }
      })
      .catch(err => {
        submitBtn.textContent = originalBtnText;
        submitBtn.disabled = false;
        feedbackMessage.textContent = "Route blocked. Please re-initialize transmission or check network access.";
        feedbackMessage.className = "form-message error";
        feedbackMessage.style.display = "block";
      });
    });
  }

  // Theme switching is managed centrally by layout-loader.js ('selected-theme').
});
