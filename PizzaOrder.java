import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

import javafx.application.Application;
import javafx.geometry.Insets;
import javafx.geometry.Pos;
import javafx.scene.Scene;
import javafx.scene.control.Alert;
import javafx.scene.control.Button;
import javafx.scene.control.CheckBox;
import javafx.scene.control.Label;
import javafx.scene.control.RadioButton;
import javafx.scene.control.TextField;
import javafx.scene.control.Toggle;
import javafx.scene.control.ToggleGroup;
import javafx.scene.layout.HBox;
import javafx.scene.layout.VBox;
import javafx.stage.Stage;

public class PizzaOrder extends Application {
    private static final String INK = "#26362e";
    private static final String MUTED = "#718078";
    private static final String GREEN = "#477a53";

    @Override
    public void start(Stage stage) {
        TextField nameField = new TextField();
        nameField.setPromptText("Your name");

        TextField phoneField = new TextField();
        phoneField.setPromptText("Phone number");

        TextField addressField = new TextField();
        addressField.setPromptText("Delivery address");

        ToggleGroup sizeGroup = new ToggleGroup();
        RadioButton small = radioOption("Small  ·  $8.99", sizeGroup, new SizeChoice("Small", 8.99));
        RadioButton medium = radioOption("Medium  ·  $11.99", sizeGroup, new SizeChoice("Medium", 11.99));
        RadioButton large = radioOption("Large  ·  $14.99", sizeGroup, new SizeChoice("Large", 14.99));
        medium.setSelected(true);

        ToggleGroup crustGroup = new ToggleGroup();
        RadioButton thinCrust = radioOption("Thin", crustGroup, "Thin");
        RadioButton thickCrust = radioOption("Thick", crustGroup, "Thick");
        thinCrust.setSelected(true);

        CheckBox pepperoni = new CheckBox("Pepperoni");
        CheckBox mushrooms = new CheckBox("Mushrooms");
        CheckBox anchovies = new CheckBox("Anchovies");
        List<CheckBox> toppings = Arrays.asList(pepperoni, mushrooms, anchovies);

        VBox form = new VBox(16);
        form.setMaxWidth(620);
        form.setPadding(new Insets(30));
        form.setStyle("-fx-background-color: #fffdf8; -fx-background-radius: 12;");

        Label title = new Label("The Pizza Order");
        title.setStyle("-fx-font-size: 30px; -fx-font-weight: bold; -fx-text-fill: " + INK + ";");
        Label subtitle = new Label("A fresh pizza, made your way and delivered to your door.");
        subtitle.setWrapText(true);
        subtitle.setStyle("-fx-font-size: 14px; -fx-text-fill: " + MUTED + ";");

        VBox contactSection = section("DELIVERY DETAILS",
                nameField, phoneField, addressField);
        VBox sizeSection = section("PICK A SIZE", new HBox(18, small, medium, large));
        VBox crustSection = section("CHOOSE YOUR CRUST", new HBox(18, thinCrust, thickCrust));
        HBox toppingsRow = new HBox(18);
        toppingsRow.getChildren().addAll(toppings);
        VBox toppingsSection = section("ADD TOPPINGS  ·  $1.25 EACH", toppingsRow);

        Button placeOrder = new Button("PLACE ORDER");
        placeOrder.setStyle("-fx-background-color: " + GREEN + "; -fx-text-fill: white; -fx-font-weight: bold; -fx-padding: 12 22; -fx-background-radius: 6;");
        Button clear = new Button("CLEAR");
        clear.setStyle("-fx-background-color: transparent; -fx-text-fill: " + INK + "; -fx-border-color: #d9d3c7; -fx-padding: 11 20; -fx-background-radius: 6; -fx-border-radius: 6;");
        HBox actions = new HBox(10, placeOrder, clear);
        actions.setAlignment(Pos.CENTER_LEFT);

        placeOrder.setOnAction(event -> showOrder(nameField, phoneField, addressField, sizeGroup, crustGroup, toppings));
        clear.setOnAction(event -> {
            nameField.clear();
            phoneField.clear();
            addressField.clear();
            medium.setSelected(true);
            thinCrust.setSelected(true);
            toppings.forEach(topping -> topping.setSelected(false));
        });

        form.getChildren().addAll(title, subtitle, contactSection, sizeSection, crustSection, toppingsSection, actions);

        VBox page = new VBox(form);
        page.setAlignment(Pos.CENTER);
        page.setPadding(new Insets(24));
        page.setStyle("-fx-background-color: #eef3e9;");

        Scene scene = new Scene(page, 760, 760);
        stage.setTitle("The Pizza Order");
        stage.setMinWidth(560);
        stage.setMinHeight(620);
        stage.setScene(scene);
        stage.show();
    }

    private static VBox section(String heading, javafx.scene.Node... content) {
        Label label = new Label(heading);
        label.setStyle("-fx-font-size: 11px; -fx-font-weight: bold; -fx-text-fill: " + MUTED + ";");
        VBox box = new VBox(9);
        box.getChildren().add(label);
        box.getChildren().addAll(content);
        return box;
    }

    private static RadioButton radioOption(String text, ToggleGroup group, Object value) {
        RadioButton button = new RadioButton(text);
        button.setToggleGroup(group);
        button.setUserData(value);
        button.setStyle("-fx-text-fill: " + INK + ";");
        return button;
    }

    private static void showOrder(
            TextField nameField,
            TextField phoneField,
            TextField addressField,
            ToggleGroup sizeGroup,
            ToggleGroup crustGroup,
            List<CheckBox> toppings) {
        String name = nameField.getText().trim();
        String phone = phoneField.getText().trim();
        String address = addressField.getText().trim();
        if (name.isEmpty() || phone.isEmpty() || address.isEmpty()) {
            Alert alert = new Alert(Alert.AlertType.WARNING);
            alert.setTitle("Delivery details needed");
            alert.setHeaderText("Please complete your delivery details.");
            alert.setContentText("Enter your name, phone number, and delivery address before ordering.");
            alert.showAndWait();
            return;
        }

        Toggle selectedSize = sizeGroup.getSelectedToggle();
        Toggle selectedCrust = crustGroup.getSelectedToggle();
        SizeChoice size = (SizeChoice) selectedSize.getUserData();
        double total = size.price;
        List<String> selectedToppings = new ArrayList<>();
        for (CheckBox topping : toppings) {
            if (topping.isSelected()) {
                selectedToppings.add(topping.getText());
                total += 1.25;
            }
        }

        String toppingSummary = selectedToppings.isEmpty()
                ? "No extra toppings"
                : String.join(", ", selectedToppings);
        String summary = String.format(
                Locale.US,
                "For: %s%nPhone: %s%nDeliver to: %s%nSize: %s%nCrust: %s%nToppings: %s%n%nTotal: $%.2f",
                name,
                phone,
                address,
                size.name,
                selectedCrust.getUserData(),
                toppingSummary,
                total);

        Alert alert = new Alert(Alert.AlertType.INFORMATION);
        alert.setTitle("Order placed");
        alert.setHeaderText("Your pizza is on its way!");
        alert.setContentText(summary);
        alert.showAndWait();
    }

    private static final class SizeChoice {
        private final String name;
        private final double price;

        private SizeChoice(String name, double price) {
            this.name = name;
            this.price = price;
        }
    }

    public static void main(String[] args) {
        launch(args);
    }
}